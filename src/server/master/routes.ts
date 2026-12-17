import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { registerRoute } from '../http/routeDef.ts';
import { withOperationLog } from './operationLog.ts';
import { registerMixRoutes } from './mixRoutes.ts';
import { notFound } from './results.ts';
import {
  CREATE_FAILURES,
  DELETE_FAILURES,
  MASTER_BODY_LIMIT_BYTES,
  READ_FAILURES,
  TAG,
  UPDATE_FAILURES,
  codeParam,
  logKey,
  parseBinNumber,
  responsesFor,
} from './routeSupport.ts';
import type { Logged, MasterRoutesDeps } from './routeSupport.ts';
import {
  binBody,
  binValue,
  companyBody,
  companyValue,
  contractBody,
  contractValue,
  criteriaBody,
  criteriaValue,
  usageValue,
} from './schemas.ts';

function registerContractRoutes(
  app: FastifyInstance,
  deps: MasterRoutesDeps,
  logged: Logged,
): void {
  const { auth, master } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/contracts',
    auth: 'required',
    tag: TAG,
    summary: '契約の一覧（契約コード順）',
    responses: responsesFor(z.array(contractValue), READ_FAILURES),
    handler: async () => master.contracts.list(),
  });
  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/contracts',
    auth: 'required-admin',
    tag: TAG,
    summary: '契約の登録（管理者）',
    body: contractBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(contractValue, CREATE_FAILURES),
    handler: async ({ body }) =>
      logged('contract.create', logKey(body.contractCode), () => master.contracts.create(body)),
  });
  registerRoute(app, auth, {
    method: 'PUT',
    url: '/api/contracts/:contractCode',
    auth: 'required-admin',
    tag: TAG,
    summary: '契約の修正（管理者。契約コードは変えられない）',
    body: contractBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(contractValue, UPDATE_FAILURES),
    handler: async ({ body, request }) => {
      const code = codeParam(request, 'contractCode');
      return logged('contract.update', logKey(code), () => master.contracts.update(code, body));
    },
  });
  registerRoute(app, auth, {
    method: 'DELETE',
    url: '/api/contracts/:contractCode',
    auth: 'required-admin',
    tag: TAG,
    summary: '契約の削除（管理者。使用中は 409 の in_use）',
    responses: responsesFor(z.null(), DELETE_FAILURES),
    handler: async ({ request }) => {
      const code = codeParam(request, 'contractCode');
      return logged('contract.delete', logKey(code), () => master.contracts.delete(code));
    },
  });
}

function registerBinRoutes(app: FastifyInstance, deps: MasterRoutesDeps, logged: Logged): void {
  const { auth, master } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/bins',
    auth: 'required',
    tag: TAG,
    summary: '計量ビンの一覧（ビン番号順）',
    responses: responsesFor(z.array(binValue), READ_FAILURES),
    handler: async () => master.bins.list(),
  });
  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/bins',
    auth: 'required-admin',
    tag: TAG,
    summary: '計量ビンの登録（管理者）',
    body: binBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(binValue, CREATE_FAILURES),
    handler: async ({ body }) =>
      logged('bin.create', logKey(body.binNumber), () => master.bins.create(body)),
  });
  registerRoute(app, auth, {
    method: 'PUT',
    url: '/api/bins/:binNumber',
    auth: 'required-admin',
    tag: TAG,
    summary: '計量ビンの修正（管理者。小数桁を減らすときは、成功に警告が付くことがある）',
    body: binBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(binValue, UPDATE_FAILURES),
    handler: async ({ body, request }) => {
      const binNumber = parseBinNumber(codeParam(request, 'binNumber'));
      if (binNumber === null) return notFound();
      return logged('bin.update', logKey(binNumber), () => master.bins.update(binNumber, body));
    },
  });
  registerRoute(app, auth, {
    method: 'DELETE',
    url: '/api/bins/:binNumber',
    auth: 'required-admin',
    tag: TAG,
    summary: '計量ビンの削除（管理者。使用中は 409 の in_use）',
    responses: responsesFor(z.null(), DELETE_FAILURES),
    handler: async ({ request }) => {
      const binNumber = parseBinNumber(codeParam(request, 'binNumber'));
      if (binNumber === null) return notFound();
      return logged('bin.delete', logKey(binNumber), () => master.bins.delete(binNumber));
    },
  });
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/bins/:binNumber/usage',
    auth: 'required',
    tag: TAG,
    summary: '計量ビンの使用状況（C7 の usage）',
    responses: responsesFor(usageValue, [401, 404]),
    handler: async ({ request }) => {
      const binNumber = parseBinNumber(codeParam(request, 'binNumber'));
      return binNumber === null ? notFound() : master.bins.usage(binNumber);
    },
  });
}

function registerSettingsRoutes(
  app: FastifyInstance,
  deps: MasterRoutesDeps,
  logged: Logged,
): void {
  const { auth, master } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/settings/company',
    auth: 'required',
    tag: TAG,
    summary: '会社名・工場名',
    responses: responsesFor(companyValue, READ_FAILURES),
    handler: async () => master.settings.getCompany(),
  });
  registerRoute(app, auth, {
    method: 'PUT',
    url: '/api/settings/company',
    auth: 'required-admin',
    tag: TAG,
    summary: '会社名・工場名の変更（管理者）',
    body: companyBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(companyValue, [400, 401, 403]),
    handler: async ({ body }) =>
      logged('settings.company.update', 'company', () => master.settings.saveCompany(body)),
  });
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/settings/report-criteria',
    auth: 'required',
    tag: TAG,
    summary: '合否判定基準・差の桁',
    responses: responsesFor(criteriaValue, READ_FAILURES),
    handler: async () => master.settings.getCriteria(),
  });
  registerRoute(app, auth, {
    method: 'PUT',
    url: '/api/settings/report-criteria',
    auth: 'required-admin',
    tag: TAG,
    summary: '合否判定基準・差の桁の変更（管理者）',
    body: criteriaBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(criteriaValue, [400, 401, 403]),
    handler: async ({ body }) =>
      logged('settings.criteria.update', 'report-criteria', () =>
        master.settings.saveCriteria(body),
      ),
  });
}

/** C8 の u3 の 19 操作を登録する。読み出しは `required`、書き込み・反映は `required-admin`。 */
export function registerMasterRoutes(app: FastifyInstance, deps: MasterRoutesDeps): void {
  const logged: Logged = (op, key, work) => withOperationLog(deps.logger, op, key, work);
  registerContractRoutes(app, deps, logged);
  registerMixRoutes(app, deps, logged);
  registerBinRoutes(app, deps, logged);
  registerSettingsRoutes(app, deps, logged);
}

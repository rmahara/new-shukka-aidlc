import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { registerRoute } from '../http/routeDef.ts';
import {
  CREATE_FAILURES,
  DELETE_FAILURES,
  MASTER_BODY_LIMIT_BYTES,
  READ_FAILURES,
  TAG,
  UPDATE_FAILURES,
  codeParam,
  logKey,
  responsesFor,
} from './routeSupport.ts';
import type { Logged, MasterRoutesDeps } from './routeSupport.ts';
import { mixBody, mixWithLinesValue, reflectBody, reflectValue, usageValue } from './schemas.ts';

/** 配合の 6 操作（一覧・登録・修正・削除・反映・使用状況）。 */
export function registerMixRoutes(
  app: FastifyInstance,
  deps: MasterRoutesDeps,
  logged: Logged,
): void {
  const { auth, master } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/mixes',
    auth: 'required',
    tag: TAG,
    summary: '配合の一覧（ビン別の値を含む）',
    responses: responsesFor(z.array(mixWithLinesValue), READ_FAILURES),
    handler: async () => master.mixes.list(),
  });
  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/mixes',
    auth: 'required-admin',
    tag: TAG,
    summary: '配合の登録（管理者。配合表単位量が反映済みであること）',
    body: mixBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(mixWithLinesValue, CREATE_FAILURES),
    handler: async ({ body }) =>
      logged('mix.create', logKey(body.mixNumber), () => master.mixes.create(body)),
  });
  registerRoute(app, auth, {
    method: 'PUT',
    url: '/api/mixes/:mixNumber',
    auth: 'required-admin',
    tag: TAG,
    summary: '配合の修正（管理者。配合番号は変えられない）',
    body: mixBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(mixWithLinesValue, UPDATE_FAILURES),
    handler: async ({ body, request }) => {
      const mixNumber = codeParam(request, 'mixNumber');
      return logged('mix.update', logKey(mixNumber), () => master.mixes.update(mixNumber, body));
    },
  });
  registerRoute(app, auth, {
    method: 'DELETE',
    url: '/api/mixes/:mixNumber',
    auth: 'required-admin',
    tag: TAG,
    summary: '配合の削除（管理者。ビン別の値と一緒に。使用中は 409 の in_use）',
    responses: responsesFor(z.null(), DELETE_FAILURES),
    handler: async ({ request }) => {
      const mixNumber = codeParam(request, 'mixNumber');
      return logged('mix.delete', logKey(mixNumber), () => master.mixes.delete(mixNumber));
    },
  });
  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/mixes/reflect',
    auth: 'required-admin',
    tag: TAG,
    summary: '配合表単位量への反映（管理者。保存しない。計算結果だけを返す）',
    body: reflectBody,
    bodyLimit: MASTER_BODY_LIMIT_BYTES,
    responses: responsesFor(reflectValue, [400, 401, 403]),
    handler: async ({ body }) =>
      logged('mix.reflect', logKey(body.mixNumber), () => master.reflect.reflect(body)),
  });
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/mixes/:mixNumber/usage',
    auth: 'required',
    tag: TAG,
    summary: '配合の使用状況（C7 の usage）',
    responses: responsesFor(usageValue, [401, 404]),
    handler: async ({ request }) => master.mixes.usage(codeParam(request, 'mixNumber')),
  });
}

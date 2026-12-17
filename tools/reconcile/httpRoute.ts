import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from '../../src/server/main.ts';
import type { Result } from '../../src/shared/result.ts';
import type { DeliveryNote, SlipSheet, UnitWeighingReport } from '../../src/shared/report.ts';
import { unexpectedError } from '../common/errors.ts';
import { findFreePort } from '../common/freePort.ts';
import { unitWeighingOutcome } from './reportResult.ts';
import { collectByRanges } from './ranges.ts';
import type { FetchRange } from './ranges.ts';
import { slipKeyId } from './truthSchema.ts';
import type { TruthSlipKey } from './truthSchema.ts';

// 既定の経路: 一時のコピーでサーバーを起動し（127.0.0.1・ランダムなパスワード・空の webRoot）、admin でログインして、
// 帳票の API を呼ぶ。利用者が見る帳票と同じ経路で比べる。サーバーは、終わったら必ず止める。

const PASSWORD_BYTES = 24;
const SESSION_COOKIE = 'sid';
const LOGIN_PATH = '/api/auth/login';
const NO_SINK = { write: (): boolean => true };

export interface HttpResult {
  readonly unitSlips: ReadonlyMap<string, SlipSheet>;
  readonly notes: ReadonlyMap<string, DeliveryNote>;
  /** 警告（帳票に出さなかったビン）のある伝票を示す文の種類の数。 */
  readonly warningSlips: number;
}

class Session {
  readonly #base: string;
  readonly #cookie: string;

  constructor(base: string, cookie: string) {
    this.#base = base;
    this.#cookie = cookie;
  }

  async get(path: string): Promise<{ status: number; body: unknown }> {
    const response = await fetch(this.#base + path, { headers: { cookie: this.#cookie } });
    try {
      return { status: response.status, body: await response.json() };
    } catch {
      throw unexpectedError();
    }
  }
}

async function login(base: string, password: string): Promise<Session> {
  const response = await fetch(base + LOGIN_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password }),
  });
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0] ?? '')
    .find((c) => c.startsWith(SESSION_COOKIE + '='));
  if (!response.ok || cookie === undefined) throw unexpectedError();
  return new Session(base, cookie);
}

function query(range: FetchRange): string {
  const params = new URLSearchParams({
    shipDateFrom: range.dateFrom,
    shipDateTo: range.dateTo,
    printCriteria: 'true',
  });
  if (range.shipNoFrom !== undefined) params.set('shipNoFrom', range.shipNoFrom);
  if (range.shipNoTo !== undefined) params.set('shipNoTo', range.shipNoTo);
  return params.toString();
}

async function fetchUnitWeighing(
  session: Session,
  dates: readonly string[],
  warnings: Set<string>,
): Promise<Map<string, SlipSheet>> {
  const sheets = await collectByRanges(dates, async (range) => {
    const { body } = await session.get('/api/reports/unit-weighing?' + query(range));
    const result = body as Result<UnitWeighingReport>;
    return unitWeighingOutcome(result, (lines) => {
      for (const line of lines) warnings.add(line.split(': ')[0] ?? '');
    });
  });
  return new Map(sheets.map((s) => [slipKeyId(s), s]));
}

async function fetchNotes(
  session: Session,
  keys: readonly TruthSlipKey[],
): Promise<Map<string, DeliveryNote>> {
  const notes = new Map<string, DeliveryNote>();
  for (const key of keys) {
    const path = [key.shipDate, key.shipNo, key.branchNo, key.slipNo].join('/');
    const { status, body } = await session.get('/api/reports/delivery-note/' + path);
    const result = body as Result<DeliveryNote>;
    if (status === 404) continue; // 伝票がない。比べない（compare が missing-in-new にする）
    if (!result.ok || result.value === null) throw unexpectedError();
    notes.set(slipKeyId(key), result.value);
  }
  return notes;
}

/** サーバーを起動し、帳票を取って、止める。 */
export async function fetchViaHttp(
  copyPath: string,
  workDir: string,
  dates: readonly string[],
  noteKeys: readonly TruthSlipKey[],
): Promise<HttpResult> {
  const webRoot = join(workDir, 'empty-web');
  mkdirSync(webRoot, { recursive: true });
  const password = randomBytes(PASSWORD_BYTES).toString('hex');
  const server = await startServer(
    {
      PORT: String(await findFreePort()),
      HOST: '127.0.0.1',
      LOG_LEVEL: 'silent',
      DB_PATH: copyPath,
      ADMIN_PASSWORD: password,
      USER_PASSWORD: randomBytes(PASSWORD_BYTES).toString('hex'),
    },
    { webRoot, stderr: NO_SINK },
  );
  try {
    const session = await login(server.address, password);
    const warnings = new Set<string>();
    const unitSlips = await fetchUnitWeighing(session, dates, warnings);
    const notes = await fetchNotes(session, noteKeys);
    return { unitSlips, notes, warningSlips: warnings.size };
  } finally {
    await server.stop();
  }
}

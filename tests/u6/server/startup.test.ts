import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DYNAMIC_LOAD_UNIT } from '../../../src/server/batch/index.ts';
import { openDatabase } from '../../../src/server/db/database.ts';
import { startServer } from '../../../src/server/main.ts';
import type { RunningServer } from '../../../src/server/main.ts';
import { SlipPortCheckError } from '../../../src/server/slip/index.ts';
import { createWebRoot } from '../../u1/support/harness.ts';

// 起動の手順（main.ts）: u6 の見張りの登録と、起動の確認（NFR7.39・NFR8.50）。
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.();
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function start(
  options: Parameters<typeof startServer>[1],
  lines: string[],
): Promise<RunningServer> {
  const dir = mkdtempSync(join(tmpdir(), 'shukka-u6-'));
  cleanups.push(() =>
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  );
  const webRoot = createWebRoot();
  cleanups.push(() => rmSync(webRoot, { recursive: true, force: true }));
  return startServer(
    {
      PORT: String(await freePort()),
      DB_PATH: join(dir, 'd.db'),
      LOG_LEVEL: 'info',
      ADMIN_PASSWORD: 'fixture-admin-pw-77',
      USER_PASSWORD: 'fixture-user-pw-88',
    },
    { webRoot, logDestination: { write: (l: string) => void lines.push(l) }, ...options },
  );
}

describe('起動の手順', () => {
  it('DYNAMIC_LOAD_UNIT は u6', () => {
    expect(DYNAMIC_LOAD_UNIT).toBe('u6');
  });

  it('既定で起動でき、guard-check の Bin に u6、slip-port-check に u6 が出る。/api/batches は 401', async () => {
    const lines: string[] = [];
    const running = await start({}, lines);
    cleanups.push(() => running.stop());
    const entries = lines.map((l) => JSON.parse(l));
    expect(entries.find((e) => e.event === 'guard-check')).toMatchObject({
      missing: [],
      kinds: { Bin: ['u4', 'u6'] },
    });
    expect(entries.find((e) => e.event === 'slip-port-check')).toMatchObject({
      missing: [],
      registrants: ['u6'],
    });
    expect((await running.app.inject({ method: 'GET', url: '/api/batches' })).statusCode).toBe(401);
  }, 60000);

  it('既定の起動で、u6 の見張りが本物の口に登録され、バッチを持つ伝票の削除と、明細を持つビンの削除が in_use になる', async () => {
    const lines: string[] = [];
    const running = await start({}, lines);
    cleanups.push(() => running.stop());
    const headers = {
      cookie: `sid=${running.sessions.create('admin', 'administrator').sessionId}`,
    };
    const db = openDatabase(running.config.dbPath);
    db.exec(
      "INSERT INTO contracts (contract_code, contractor_name, site_name) VALUES ('C0001', 'テスト施工', 'テスト現場');" +
        " INSERT INTO mixes (mix_number, mix_name, volume_surcharge) VALUES ('M1', 'テスト配合', '0');" +
        " INSERT INTO bins (bin_number, material_name, category, bin_symbol, decimal_places, is_in_use) VALUES (1, 'テスト材料', 1, 'C1', 0, 1);" +
        " INSERT INTO plans VALUES ('2026-12-01', 1, 1, 'C0001', 'M1', '1.00', '08:00', '');" +
        " INSERT INTO slips VALUES ('2026-12-01', 1, 1, 1, 'C0001', 'M1', 1, 'テスト車1', '4.00', '08:30');" +
        " INSERT INTO batches VALUES ('2026-12-01', 1, 1, 1, 1, 1, '08:30', '2.00');" +
        " INSERT INTO batch_lines VALUES ('2026-12-01', 1, 1, 1, 1, 1, '100', '99', NULL);",
    );
    db.close();
    const slip = await running.app.inject({
      method: 'DELETE',
      url: '/api/slips/2026-12-01/1/1/1',
      headers,
    });
    expect(slip.statusCode).toBe(409);
    expect(slip.json().errors[0].kind).toBe('in_use');
    const bin = await running.app.inject({ method: 'DELETE', url: '/api/bins/1', headers });
    expect(bin.statusCode).toBe(409);
    expect(bin.json().errors[0].kind).toBe('in_use');
  }, 60000);

  // DYNAMIC_LOAD_UNIT を一覧から落としても、起動の確認は「一覧にある単位の登録が足りるか」だけを見るので、起動は止まらない
  // （落とした単位は、確認の対象から外れるだけ）。そのため、落としたことを起動で検出するテストは書けない。
  // 代わりに、main.ts の既定の一覧に DYNAMIC_LOAD_UNIT があることを、ソースで確かめる。
  it('main.ts の既定の組み込みの一覧に、DYNAMIC_LOAD_UNIT と SLIP_UNIT が入っている', () => {
    const source = readFileSync('src/server/main.ts', 'utf8');
    const list =
      /const builtInUnits = options\.builtInUnits \?\? \[([\s\S]*?)\];/.exec(source)?.[1] ?? '';
    expect(list).toContain('DYNAMIC_LOAD_UNIT');
    expect(list).toContain('SLIP_UNIT');
  });

  it('u6 を組み込んだと宣言して、u6 の登録がなければ、起動が止まる', async () => {
    const lines: string[] = [];
    await expect(
      start(
        {
          builtInUnits: ['u4', 'u6'],
          registerGuards: (port) => {
            for (const registrant of ['u4', 'u6']) {
              const guard = { registrant, usedByCategories: [], countUsages: () => [] };
              for (const kind of ['Contract', 'Mix', 'Bin'] as const) port.register(kind, guard);
            }
          },
        },
        lines,
      ),
    ).rejects.toThrow(SlipPortCheckError);
    const entry = lines.map((l) => JSON.parse(l)).find((e) => e.event === 'slip-port-check');
    expect(entry.missing).toEqual(['u6']);
    expect(lines.some((l) => l.includes('"event":"app.start"'))).toBe(false);
  }, 60000);
});

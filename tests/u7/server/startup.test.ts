import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import { startServer } from '../../../src/server/main.ts';
import type { RunningServer } from '../../../src/server/main.ts';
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
  const dir = mkdtempSync(join(tmpdir(), 'shukka-u7-'));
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

describe('起動の手順（u7）', () => {
  it('u7 の操作が組み込まれる。ログインなしは 401、ログイン済みは、本物のデータで帳票を返す', async () => {
    const lines: string[] = [];
    const running = await start({}, lines);
    cleanups.push(() => running.stop());
    const url = '/api/reports/unit-weighing?shipDateFrom=2026-12-01&shipDateTo=2026-12-01';
    expect((await running.app.inject({ method: 'GET', url })).statusCode).toBe(401);
    expect(
      (
        await running.app.inject({
          method: 'GET',
          url: '/api/reports/delivery-note/2026-12-01/1/1/1',
        })
      ).statusCode,
    ).toBe(401);
    const db = openDatabase(running.config.dbPath);
    db.exec(
      "INSERT INTO contracts (contract_code, contractor_name, site_name) VALUES ('C0001', 'テスト施工', 'テスト現場');" +
        " INSERT INTO mixes (mix_number, mix_name, volume_surcharge) VALUES ('M1', 'テスト配合', '1');" +
        " INSERT INTO bins (bin_number, material_name, category, bin_symbol, decimal_places, is_in_use) VALUES (1, 'テスト材料', 1, 'C1', 0, 1);" +
        " INSERT INTO plans VALUES ('2026-12-01', 1, 1, 'C0001', 'M1', '1.00', '08:00', '');" +
        " INSERT INTO slips VALUES ('2026-12-01', 1, 1, 1, 'C0001', 'M1', 1, 'テスト車1', '4.00', '08:30');",
    );
    db.close();
    const headers = { cookie: `sid=${running.sessions.create('user', 'general').sessionId}` };
    const report = await running.app.inject({ method: 'GET', url, headers });
    expect(report.statusCode).toBe(200);
    expect(report.json().value.slipCount).toBe(1);
    const note = await running.app.inject({
      method: 'GET',
      url: '/api/reports/delivery-note/2026-12-01/1/1/1',
      headers,
    });
    expect(note.statusCode).toBe(200);
    expect(note.json().value.addressee).toBe('テスト施工 殿');
  }, 60000);

  it('u7 は見張り・口を持たないので、main.ts の既定の組み込みの一覧を変えない（u4・u5・u6 のまま）', () => {
    const source = readFileSync('src/server/main.ts', 'utf8');
    const list =
      /const builtInUnits = options\.builtInUnits \?\? \[([\s\S]*?)\];/.exec(source)?.[1] ?? '';
    expect(list).not.toMatch(/u7|REPORT/i);
    expect(source).toContain('createReportModule');
  });
});

import { rmSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '../../../src/server/logger.ts';
import { startServer } from '../../../src/server/main.ts';
import type { RunningServer } from '../../../src/server/main.ts';
import {
  BUILT_IN_UNITS,
  EXPECTED_REGISTRANTS,
  GuardCheckError,
  USED_BY,
  verifyGuardRegistrations,
} from '../../../src/server/master/index.ts';
import { mergeUsages, inUseFailure } from '../../../src/server/master/deletionGuard.ts';
import { createWebRoot } from '../../u1/support/harness.ts';
import { binInput, seedBins, seedMix } from '../support/builders.ts';
import { registerAll, setupModule, testGuard } from '../support/moduleSetup.ts';

describe('件数の足し合わせ・並べ替え（C7・BR16.2）', () => {
  it('同じ種類は足し合わせ、0 件の種類は除き、優先度の高い順に並べる', () => {
    const report = mergeUsages([
      { usedBy: '配合表', count: 1 },
      { usedBy: '出荷予定', count: 2 },
      { usedBy: '出荷予定', count: 3 },
      { usedBy: '動荷重', count: 0 },
      { usedBy: '出荷実績', count: 4 },
    ]);
    expect(report).toEqual({
      total: 10,
      byUsedBy: [
        { usedBy: '出荷実績', count: 4 },
        { usedBy: '出荷予定', count: 5 },
        { usedBy: '配合表', count: 1 },
      ],
    });
  });

  it('見張りがなければ、件数 0（Contract・Mix）', () => {
    const s = setupModule();
    expect(s.guard.usage('Contract', 'C0001').value).toEqual({ total: 0, byUsedBy: [] });
    expect(s.guard.checkDelete('Mix', 'M001').ok).toBe(true);
  });

  it('登録されたすべての見張りを呼び、足し合わせる。checkDelete は 1 件でもあれば in_use', () => {
    const s = setupModule();
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [], () => [{ usedBy: '出荷予定', count: 1 }]),
      ['Bin'],
    );
    registerAll(
      s.guard,
      testGuard(s.db, 'u6', [], () => [{ usedBy: '動荷重', count: 2 }]),
      ['Bin'],
    );
    expect(s.guard.usage('Bin', '1').value?.byUsedBy).toEqual([
      { usedBy: '動荷重', count: 2 },
      { usedBy: '出荷予定', count: 1 },
    ]);
    expect(s.guard.checkDelete('Bin', '1').errors[0]?.kind).toBe('in_use');
  });

  it('u3 自身の「配合表」の数えは、使用を外したビンの行も含む', () => {
    const s = setupModule();
    seedBins(s.master);
    seedMix(s.master);
    s.master.bins.update(3, binInput(3, { binSymbol: 'S1', isInUse: false }) as never);
    expect(s.guard.usage('Bin', '3').value).toEqual({
      total: 1,
      byUsedBy: [{ usedBy: USED_BY.mixTable, count: 1 }],
    });
  });

  it('見張りは、種類ごとに別。Contract の見張りは Bin に影響しない', () => {
    const s = setupModule();
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [], () => [{ usedBy: '出荷予定', count: 9 }]),
      ['Contract'],
    );
    expect(s.guard.usage('Bin', '1').value?.total).toBe(0);
    expect(s.guard.registrants()).toEqual({ Contract: ['u4'], Mix: [], Bin: [] });
  });

  it('知らせる文は、先頭の種類から作る', () => {
    const failure = inUseFailure('Mix', {
      total: 3,
      byUsedBy: [
        { usedBy: '出荷実績', count: 1 },
        { usedBy: '出荷予定', count: 2 },
      ],
    });
    expect(failure.errors[0]?.message).toBe(
      'この配合は出荷実績（1 件）で使われているため、削除できません。',
    );
  });
});

describe('見張りの登録の確認（BR16.3・NFR7.16・NFR8.34）', () => {
  const makeLogger = () => {
    const lines: string[] = [];
    return { lines, logger: createLogger('info', { write: (l: string) => void lines.push(l) }) };
  };

  it('期待する登録者の表は、C7 のとおり（Contract・Mix: u4、Bin: u4・u6）', () => {
    expect(EXPECTED_REGISTRANTS).toEqual({ Contract: ['u4'], Mix: ['u4'], Bin: ['u4', 'u6'] });
  });

  it('組み込まれたユニットの一覧は、いまは空。起動は失敗しない（登録がなくても）', () => {
    expect(BUILT_IN_UNITS).toEqual([]);
    const s = setupModule();
    const { lines, logger } = makeLogger();
    expect(verifyGuardRegistrations(s.guard, logger).missing).toEqual([]);
    const entry = JSON.parse(lines[0] ?? '{}');
    expect(entry).toMatchObject({ event: 'guard-check', level: 30, missing: [] });
  });

  it('組み込まれたユニットの登録が欠けていれば、足りない登録の名前を記録に出して止める', () => {
    const s = setupModule();
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [], () => []),
      ['Contract', 'Mix'],
    );
    const { lines, logger } = makeLogger();
    expect(() => verifyGuardRegistrations(s.guard, logger, ['u4', 'u6'])).toThrow(GuardCheckError);
    const entry = JSON.parse(lines[0] ?? '{}');
    expect(entry).toMatchObject({ event: 'guard-check', level: 50, missing: ['u4:Bin', 'u6:Bin'] });
  });

  it('組み込まれていないユニットの登録は、期待しない（u6 がまだ作られていない）', () => {
    const s = setupModule();
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [], () => []),
      ['Contract', 'Mix', 'Bin'],
    );
    const { logger } = makeLogger();
    expect(verifyGuardRegistrations(s.guard, logger, ['u4']).missing).toEqual([]);
  });

  it('すべて揃っていれば通り、登録者の一覧を info で 1 行出す', () => {
    const s = setupModule();
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [], () => []),
      ['Contract', 'Mix', 'Bin'],
    );
    registerAll(
      s.guard,
      testGuard(s.db, 'u6', [], () => []),
      ['Bin'],
    );
    const { lines, logger } = makeLogger();
    verifyGuardRegistrations(s.guard, logger, ['u4', 'u6']);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      kinds: { Contract: ['u4'], Mix: ['u4'], Bin: ['u4', 'u6'] },
      missing: [],
    });
  });
});

describe('起動の手順の最後の確認', () => {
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
    const dir = mkdtempSync(join(tmpdir(), 'shukka-guard-'));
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

  it('既定では起動でき、記録に guard-check の行が出る', async () => {
    const lines: string[] = [];
    const running = await start({}, lines);
    cleanups.push(() => running.stop());
    expect(lines.some((l) => l.includes('"event":"guard-check"'))).toBe(true);
  }, 60000);

  it('組み込まれたユニットの見張りが登録されていなければ、起動が止まる（待ち受けない）', async () => {
    const lines: string[] = [];
    await expect(start({ builtInUnits: ['u4'] }, lines)).rejects.toThrow(GuardCheckError);
    const entry = lines.map((l) => JSON.parse(l)).find((e) => e.event === 'guard-check');
    expect(entry.missing).toEqual(['u4:Contract', 'u4:Mix', 'u4:Bin']);
    expect(lines.some((l) => l.includes('"event":"app.start"'))).toBe(false);
  }, 60000);

  it('登録があれば、起動できる', async () => {
    const lines: string[] = [];
    const running = await start(
      {
        builtInUnits: ['u4'],
        registerGuards: (port) => {
          const guard = { registrant: 'u4', usedByCategories: [], countUsages: () => [] };
          port.register('Contract', guard);
          port.register('Mix', guard);
          port.register('Bin', guard);
        },
      },
      lines,
    );
    cleanups.push(() => running.stop());
    expect(lines.some((l) => l.includes('"event":"app.start"'))).toBe(true);
  }, 60000);
});

import { join } from 'node:path';
import type { PathContext } from '../../../tools/common/paths.ts';
import { importLegacy } from '../../../tools/import-legacy/run.ts';
import type { ImportHooks, ImportOptions } from '../../../tools/import-legacy/run.ts';
import { smallExample, writeLegacyDb } from './legacyDb.ts';
import type { LegacyData, WriteOptions } from './legacyDb.ts';
import { makeTmpDir, makeTmpRoot } from './tmpRepo.ts';

// 取り込みのテストの部品。根（一時のフォルダ）と、旧 DB・取り込み先の置き場所（根の外の一時のフォルダ）を作る。

export interface Fixture {
  readonly context: PathContext;
  readonly dir: string;
  readonly legacyPath: string;
  readonly targetPath: string;
  options(extra?: Partial<ImportOptions>): ImportOptions;
  cleanup(): void;
}

export function makeFixture(data: LegacyData = smallExample(), write: WriteOptions = {}): Fixture {
  const root = makeTmpRoot();
  const dir = makeTmpDir('u8-data-');
  const legacyPath = join(dir.root, 'legacy.db');
  const targetPath = join(dir.root, 'target.db');
  writeLegacyDb(legacyPath, data, write);
  return {
    context: { root: root.root },
    dir: dir.root,
    legacyPath,
    targetPath,
    options: (extra = {}) => ({
      legacyPath,
      targetPath,
      confirmedFictional: true,
      expectSampleCounts: false,
      ...extra,
    }),
    cleanup: () => {
      root.cleanup();
      dir.cleanup();
    },
  };
}

/** 取り込みを実行して、取り込み先を返す。 */
export function importInto(
  fixture: Fixture,
  hooks: ImportHooks = {},
  extra: Partial<ImportOptions> = {},
) {
  return importLegacy(fixture.options(extra), { context: fixture.context, hooks });
}

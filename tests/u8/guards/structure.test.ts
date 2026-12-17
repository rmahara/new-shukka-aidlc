import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

// 構造の検査（NFR8.67〜8.75）。道具の原本（tools/）を文字として読み、禁止の形がないことを確かめる。

const ROOT = process.cwd();

function listTs(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listTs(path) : path.endsWith('.ts') ? [path] : [];
  });
}

const TOOL_FILES = listTs(join(ROOT, 'tools')).map((path) => ({
  name: relative(ROOT, path).split(sep).join('/'),
  text: readFileSync(path, 'utf8'),
}));

function offenders(pattern: RegExp, allow: readonly string[] = []): string[] {
  return TOOL_FILES.filter((f) => !allow.includes(f.name) && pattern.test(f.text)).map(
    (f) => f.name,
  );
}

describe('tools/ の構造', () => {
  it('道具の原本が、見つかっている（検査が空振りしない）', () => {
    expect(TOOL_FILES.length).toBeGreaterThan(25);
    expect(TOOL_FILES.map((f) => f.name)).toContain('tools/import-legacy/writer.ts');
  });

  it('ドライブ文字つきの絶対パス・shukka.db（アプリの DB）を、書かない', () => {
    expect(offenders(/[A-Za-z]:[\\/]/)).toEqual([]);
    expect(offenders(/shukka\.db/)).toEqual([]);
  });

  it('eval・new Function・動的 import を、使わない', () => {
    expect(offenders(/\beval\s*\(/)).toEqual([]);
    expect(offenders(/new\s+Function\b/)).toEqual([]);
    expect(offenders(/\bimport\s*\(/)).toEqual([]);
  });

  it('削除・破棄・全消去の SQL と、外部キーの無効化を、書かない', () => {
    expect(offenders(/\bDELETE\s+FROM\b/i)).toEqual([]);
    expect(offenders(/\bDROP\s+(TABLE|INDEX|VIEW)\b/i)).toEqual([]);
    expect(offenders(/\bTRUNCATE\s+TABLE\b/i)).toEqual([]);
    expect(offenders(/foreign_keys\s*=\s*(OFF|0)/i)).toEqual([]);
  });

  it('旧 DB のパスで、直接 new Database しない（開くのは、コピーだけ）', () => {
    expect(offenders(/new\s+Database\([^)]*legacyPath/)).toEqual([]);
    expect(
      offenders(/new\s+Database\(/, [
        'tools/import-legacy/legacyReader.ts',
        'tools/reconcile/targetCopy.ts',
        'tools/import-legacy/run.ts',
      ]),
    ).toEqual([]);
  });

  it('INSERT を書くのは、writer.ts だけ', () => {
    expect(offenders(/\bINSERT\s+INTO\b/i, ['tools/import-legacy/writer.ts'])).toEqual([]);
    const writer = TOOL_FILES.find((f) => f.name === 'tools/import-legacy/writer.ts');
    expect(writer?.text).toMatch(/INSERT INTO/);
  });

  it('ファイルを書くのは、差の報告（diffReport.ts）だけ。正解データを書き出す部品はない', () => {
    expect(
      offenders(/\b(writeFileSync|writeFile|appendFileSync|appendFile|createWriteStream)\b/, [
        'tools/reconcile/diffReport.ts',
      ]),
    ).toEqual([]);
  });

  it('console を使うのは、output.ts だけ', () => {
    expect(offenders(/\bconsole\./, ['tools/common/output.ts'])).toEqual([]);
  });

  it('ファイルは 800 行以内', () => {
    const long = TOOL_FILES.filter((f) => f.text.split('\n').length > 800).map((f) => f.name);
    expect(long).toEqual([]);
  });
});

describe('依存の向きと依存の数', () => {
  it('src/ は、tools/ を読み込まない', () => {
    const files = listTs(join(ROOT, 'src'));
    const bad = files.filter((p) => /from\s+['"][^'"]*\/tools\//.test(readFileSync(p, 'utf8')));
    expect(bad).toEqual([]);
  });

  it('依存は、u1〜u7 のままで、増えていない（PDF の読み取りなどの追加なし）', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@fastify/cookie',
      '@fastify/static',
      '@fastify/swagger',
      '@radix-ui/react-dialog',
      'better-sqlite3',
      'decimal.js',
      'fastify',
      'fastify-type-provider-zod',
      'pino',
      'react',
      'react-dom',
      'react-router',
      'zod',
    ]);
  });

  it('Git が追跡するファイルに、DB（.db・.sqlite）がない', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n');
    expect(tracked.filter((p) => /\.(db|sqlite|sqlite3)(-wal|-shm|-journal)?$/i.test(p))).toEqual(
      [],
    );
  });

  it('local-data/ は、Git に無視される', () => {
    expect(() =>
      execFileSync('git', ['check-ignore', '-q', 'local-data/x'], { cwd: ROOT, stdio: 'ignore' }),
    ).not.toThrow();
  });
});

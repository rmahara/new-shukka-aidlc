import { readFileSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// NFR3.5: 最初に読み込む塊（静的な import の先。動的な import の先は含めない）の合計が 500KB 以内（圧縮前）。
const LIMIT_BYTES = 500 * 1000;
const OUT_DIR = resolve('dist/size-check');

interface ManifestEntry {
  file: string;
  css?: string[];
  imports?: string[];
  dynamicImports?: string[];
  isEntry?: boolean;
}

function initialFiles(manifest: Record<string, ManifestEntry>): Set<string> {
  const files = new Set<string>();
  const visited = new Set<string>();
  const visit = (key: string): void => {
    if (visited.has(key)) return;
    visited.add(key);
    const entry = manifest[key];
    if (entry === undefined) throw new Error(`manifest に ${key} がありません`);
    files.add(entry.file);
    for (const css of entry.css ?? []) files.add(css);
    for (const imported of entry.imports ?? []) visit(imported);
  };
  for (const [key, entry] of Object.entries(manifest)) {
    if (entry.isEntry === true) visit(key);
  }
  return files;
}

describe('画面のファイルの大きさ（NFR3.5）', () => {
  let manifest: Record<string, ManifestEntry>;

  beforeAll(async () => {
    await build({
      configFile: resolve('vite.config.ts'),
      logLevel: 'silent',
      build: { outDir: OUT_DIR, emptyOutDir: true, manifest: true },
    });
    manifest = JSON.parse(readFileSync(resolve(OUT_DIR, '.vite/manifest.json'), 'utf8'));
  }, 120000);

  afterAll(() => {
    rmSync(OUT_DIR, { recursive: true, force: true });
  });

  it('最初に読み込む塊の合計が 500KB 以内', () => {
    const files = initialFiles(manifest);
    expect(files.size).toBeGreaterThan(0);
    const total = [...files].reduce((sum, file) => sum + statSync(resolve(OUT_DIR, file)).size, 0);
    expect(total).toBeLessThanOrEqual(LIMIT_BYTES);
  });

  it('ルートごとに分けた画面は、最初の塊に含まれない', () => {
    const initial = initialFiles(manifest);
    const dynamic = Object.values(manifest).filter(
      (e) => e.isEntry !== true && e.file.endsWith('.js'),
    );
    expect(dynamic.length).toBeGreaterThan(0);
    for (const chunk of dynamic) expect(initial.has(chunk.file)).toBe(false);
  });
});

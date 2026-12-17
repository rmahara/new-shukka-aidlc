import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ToolError } from '../../../tools/common/errors.ts';
import { loadTruth, MAX_TRUTH_BYTES } from '../../../tools/reconcile/truthLoad.ts';
import { smallTruth, writeTruth } from '../support/handTruth.ts';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'u8-truth-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function failureOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error: unknown) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('失敗するはずの読み込みが成功した');
}

describe('truthLoad: 正解データの読み込み', () => {
  it('手で控えた正しいデータは、そのまま読める', () => {
    const truth = loadTruth(writeTruth(dir, smallTruth()));
    expect(truth.source).toBe('legacy-manual');
    expect(truth.unitWeighing[0]?.rows).toHaveLength(4);
  });

  it.each(['legacy-pdf', 'legacy-screen', 'legacy-manual'])(
    'source が %s なら受け付ける',
    (source) => {
      expect(loadTruth(writeTruth(dir, { ...smallTruth(), source })).source).toBe(source);
    },
  );

  it.each(['new-system', 'self', ''])(
    'source が「%s」（新システム由来・自己一致）なら、データの失敗（3）で、列の名前 source を示す',
    (source) => {
      const error = failureOf(() => loadTruth(writeTruth(dir, { ...smallTruth(), source })));
      expect(error.exitCode).toBe(3);
      expect(error.problems).toEqual([{ table: 'truth', column: 'source', reason: 'shape' }]);
    },
  );

  it('source がなければ、データの失敗（3）', () => {
    const withoutSource: Record<string, unknown> = { ...smallTruth() };
    delete withoutSource['source'];
    expect(failureOf(() => loadTruth(writeTruth(dir, withoutSource))).exitCode).toBe(3);
  });

  it('JSON でないファイルは、値を出さずデータの失敗（3）', () => {
    const path = join(dir, 'bad.json');
    writeFileSync(path, '{ ZZ-MARKER not json', 'utf8');
    const error = failureOf(() => loadTruth(path));
    expect(error.exitCode).toBe(3);
    expect(JSON.stringify(error)).not.toContain('ZZ-MARKER');
  });

  it('宣言した件数と中身が合わなければ、データの失敗（3）', () => {
    const truth = smallTruth();
    const bad = { ...truth, declared: { ...truth.declared, unitWeighingRows: 5 } };
    const error = failureOf(() => loadTruth(writeTruth(dir, bad)));
    expect(error.exitCode).toBe(3);
    expect(error.problems[0]).toMatchObject({
      column: 'declared.unitWeighingRows',
      reason: 'mismatch',
    });
  });

  it('控えた計量値の計が、控えた計と合わなければ、誤記として見つける', () => {
    const truth = smallTruth();
    const slip = truth.unitWeighing[0]!;
    const rows = slip.rows.map((r) =>
      r.kind === 'measuredTotal' ? { ...r, cells: ['1351', ...r.cells.slice(1)] } : r,
    );
    const bad = { ...truth, unitWeighing: [{ ...slip, rows }] };
    const error = failureOf(() => loadTruth(writeTruth(dir, bad)));
    expect(error.problems[0]).toMatchObject({ column: 'unitWeighing.sumChecks' });
  });

  it('桁区切りのカンマ・全角の数字は、読み込みで半角にそろう（旧アプリの表記の吸収）', () => {
    const truth = smallTruth();
    const note = truth.deliveryNotes[0]!;
    const changed = {
      ...truth,
      deliveryNotes: [{ ...note, items: { ...note.items, volumeText: '４．５０' } }],
    };
    expect(loadTruth(writeTruth(dir, changed)).deliveryNotes[0]?.items['volumeText']).toBe('4.50');
  });

  it('大きさが上限（64 MB）を超えるファイルは、中を読まずデータの失敗（3）', () => {
    const path = join(dir, 'big.json');
    writeFileSync(path, '{}');
    truncateSync(path, MAX_TRUTH_BYTES + 1);
    const error = failureOf(() => loadTruth(path));
    expect(error.problems).toEqual([{ table: 'truth', column: 'size', reason: 'range' }]);
  });

  it('ファイルがなければ、置き場所の誤り（2）', () => {
    expect(failureOf(() => loadTruth(join(dir, 'none.json'))).exitCode).toBe(2);
  });
});

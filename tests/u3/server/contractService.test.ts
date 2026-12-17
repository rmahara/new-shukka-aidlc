import { beforeEach, describe, expect, it } from 'vitest';
import { contractInput, countRows } from '../support/builders.ts';
import { registerAll, setupModule, testGuard } from '../support/moduleSetup.ts';
import type { ModuleSetup } from '../support/moduleSetup.ts';

let s: ModuleSetup;

beforeEach(() => {
  s = setupModule();
});

const create = (overrides: Record<string, unknown> = {}) =>
  s.master.contracts.create(contractInput(overrides) as never);

describe('契約の登録（BR11.1・BR10.2）', () => {
  it('登録でき、一覧に出る', () => {
    const result = create();
    expect(result).toMatchObject({
      ok: true,
      value: { contractCode: 'C0001', siteName: 'テスト現場' },
    });
    expect(s.master.contracts.list().value?.map((c) => c.contractCode)).toEqual(['C0001']);
  });

  it('同じ契約コードは duplicate（大文字小文字を同一視）。新規の操作は更新にならない', () => {
    create();
    const again = create({ contractCode: 'c0001', siteName: '別の現場' });
    expect(again.ok).toBe(false);
    expect(again.errors[0]).toMatchObject({
      kind: 'duplicate',
      field: 'contractCode',
      message:
        '契約コード C0001 はすでに登録されています。その契約を直すときは、一覧から選んでください。',
      details: { existing: 'C0001' },
    });
    expect(s.master.contracts.list().value?.[0]?.siteName).toBe('テスト現場');
  });

  it('前後の空白を除いてから、重複を判定する', () => {
    create();
    expect(create({ contractCode: ' C0001 ' }).errors[0]?.kind).toBe('duplicate');
  });

  it('誤りは欄ごとにすべて集め、何も保存しない', () => {
    const result = create({
      contractCode: '',
      contractorName: '',
      siteName: 'あ'.repeat(51),
      phone: 'x',
    });
    expect(result.errors.map((e) => [e.kind, e.field])).toEqual([
      ['invalid_input', 'contractCode'],
      ['invalid_input', 'contractorName'],
      ['invalid_input', 'siteName'],
      ['invalid_input', 'phone'],
    ]);
    expect(countRows(s.db, 'contracts')).toBe(0);
  });
});

describe('契約の修正（BR10.4）', () => {
  it('識別子以外を更新する。返す契約コードは保存済みの綴り', () => {
    create({ contractCode: 'Ab-1' });
    const result = s.master.contracts.update(
      'aB-1',
      contractInput({ siteName: '更新後の現場' }) as never,
    );
    expect(result).toMatchObject({
      ok: true,
      value: { contractCode: 'Ab-1', siteName: '更新後の現場' },
    });
  });

  it('本文に別の契約コードがあっても、宛先の値を使う（本文の値は無視）', () => {
    create();
    create({ contractCode: 'C0002' });
    const result = s.master.contracts.update(
      'C0001',
      contractInput({ contractCode: 'C0002', siteName: '更新' }) as never,
    );
    expect(result.value?.contractCode).toBe('C0001');
    expect(s.master.contracts.list().value?.map((c) => [c.contractCode, c.siteName])).toEqual([
      ['C0001', '更新'],
      ['C0002', 'テスト現場'],
    ]);
  });

  it('対象がなければ not_found', () => {
    expect(s.master.contracts.update('C9999', contractInput() as never).errors[0]?.kind).toBe(
      'not_found',
    );
  });

  it('入力の誤りは invalid_input で、保存済みの値は変わらない', () => {
    create();
    const result = s.master.contracts.update(
      'C0001',
      contractInput({ contractorName: '' }) as never,
    );
    expect(result.errors[0]).toMatchObject({ kind: 'invalid_input', field: 'contractorName' });
    expect(s.master.contracts.list().value?.[0]?.contractorName).toBe('テスト施工');
  });
});

describe('契約の削除（BR11.2・BR10.5）', () => {
  it('使われていなければ削除できる', () => {
    create();
    expect(s.master.contracts.delete('c0001').ok).toBe(true);
    expect(countRows(s.db, 'contracts')).toBe(0);
  });

  it('対象がなければ not_found（削除済みの対象の再削除）', () => {
    expect(s.master.contracts.delete('C0001').errors[0]?.kind).toBe('not_found');
  });

  it('出荷実績と出荷予定が使っていれば、実績を先にした文で in_use。削除しない', () => {
    create();
    const guard = testGuard(
      s.db,
      'u4',
      [
        { usedBy: '出荷予定', priority: 2 },
        { usedBy: '出荷実績', priority: 3 },
      ],
      () => [
        { usedBy: '出荷予定', count: 4 },
        { usedBy: '出荷実績', count: 2 },
      ],
    );
    registerAll(s.guard, guard, ['Contract']);
    const result = s.master.contracts.delete('C0001');
    expect(result.errors[0]).toMatchObject({
      kind: 'in_use',
      message: 'この契約は出荷実績（2 件）で使われているため、削除できません。',
      details: {
        total: 6,
        byUsedBy: [
          { usedBy: '出荷実績', count: 2 },
          { usedBy: '出荷予定', count: 4 },
        ],
      },
    });
    expect(countRows(s.db, 'contracts')).toBe(1);
  });

  it('出荷予定だけなら、出荷予定の文になる', () => {
    create();
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [{ usedBy: '出荷予定', priority: 2 }], () => [
        { usedBy: '出荷予定', count: 1 },
      ]),
      ['Contract'],
    );
    expect(s.master.contracts.delete('C0001').errors[0]?.message).toBe(
      'この契約は出荷予定（1 件）で使われているため、削除できません。',
    );
  });

  it('見張りは、取引の中で、宛先の（保存済みの綴りの）キーで呼ばれる', () => {
    create({ contractCode: 'Ab-1' });
    const guard = testGuard(s.db, 'u4', [], () => []);
    registerAll(s.guard, guard, ['Contract']);
    s.master.contracts.delete('ab-1');
    expect(guard.inTransaction).toEqual([true]);
    expect(guard.keys).toEqual(['Ab-1']);
  });
});

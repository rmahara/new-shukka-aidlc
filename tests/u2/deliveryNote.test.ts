import { describe, expect, it } from 'vitest';
import {
  computeDeliveryNoteItems,
  type DeliverySlip,
  type MixTableValue,
} from '../../src/calc/index.ts';
import { valueOf } from './support/builders.ts';

const slip = (
  slipKey: string,
  quantity: string | null,
  departureTime: string | null,
  runningCount: number,
): DeliverySlip => ({ slipKey, quantity, departureTime, runningCount });
const mv = (
  binNumber: number,
  category: number,
  tableUnitQuantity: string,
  decimalPlaces = 0,
): MixTableValue => ({ binNumber, category, tableUnitQuantity, decimalPlaces });

const note = (
  targetSlipKey: string,
  slips: DeliverySlip[],
  mixName: string | null = null,
  mixTableValues: MixTableValue[] = [],
) => valueOf(computeDeliveryNoteItems({ targetSlipKey, slips, mixName, mixTableValues }));

// 納入書の計算項目（BR26.1〜BR26.4、AC6.2.2〜AC6.2.4）。
describe('累計（BR26.1）', () => {
  const slips = [slip('B', '3.50', '08:30', 2), slip('A', '4.00', '08:00', 1)];

  it('08:00 の 4.00 と 08:30 の 3.50 → 2 台目は 7.50（調査メモの例）。小数 2 桁', () => {
    expect(note('B', slips).cumulativeQuantity).toBe('7.50');
    expect(note('A', slips).cumulativeQuantity).toBe('4.00');
  });

  it('発時刻の昇順、同時刻は累計台数の昇順に並べる。入力の並びに依存しない（BR20.6）', () => {
    const same = [
      slip('X', '1', '09:00', 3),
      slip('Y', '2', '09:00', 2),
      slip('Z', '4', '08:59', 9),
    ];
    expect(note('X', same).cumulativeQuantity).toBe('7.00');
    expect(note('Y', same).cumulativeQuantity).toBe('6.00');
    expect(note('Y', [...same].reverse()).cumulativeQuantity).toBe('6.00');
  });

  it('発時刻が空欄の伝票は、先頭に並ぶ', () => {
    const list = [slip('A', '4', '08:00', 1), slip('N', '1.5', null, 5)];
    expect(note('A', list).cumulativeQuantity).toBe('5.50');
    expect(note('N', list).cumulativeQuantity).toBe('1.50');
  });

  it('製造量が空欄の伝票は 0 として足す（全部空欄でも、累計は 0.00）', () => {
    expect(note('A', [slip('A', null, '08:00', 1)]).cumulativeQuantity).toBe('0.00');
    expect(
      note('B', [slip('A', null, '08:00', 1), slip('B', '2', '09:00', 2)]).cumulativeQuantity,
    ).toBe('2.00');
  });

  it('対象の伝票がなければ空欄', () => {
    expect(note('Q', slips).cumulativeQuantity).toBeNull();
  });
});

describe('記号（BR26.2）', () => {
  const symbols = (mixName: string | null) => {
    const r = note('A', [], mixName);
    return [r.concreteTypeSymbol, r.cementTypeSymbol];
  };

  it('「普通 21-15-20 N」→ 「普通」・「N」（調査メモの例）', () => {
    expect(symbols('普通 21-15-20 N')).toEqual(['普通', 'N']);
  });

  it('全角の空白・タブ・連続した空白でも分ける', () => {
    expect(symbols('普通　　21-15-20\tBB')).toEqual(['普通', 'BB']);
    expect(symbols('  高強度   36-12-20   H  ')).toEqual(['高強度', 'H']);
  });

  it('語が 4 つ以上のときは、最後の語がセメントの種類', () => {
    expect(symbols('普通 21 15 20 N')).toEqual(['普通', 'N']);
  });

  it('語が 2 つ以下ならセメントの種類は空。空欄・空白だけなら、どちらも空（失敗にしない）', () => {
    expect(symbols('普通 21-15-20')).toEqual(['普通', '']);
    expect(symbols('普通')).toEqual(['普通', '']);
    expect(symbols('   ')).toEqual(['', '']);
    expect(symbols('')).toEqual(['', '']);
    expect(symbols(null)).toEqual(['', '']);
  });
});

describe('水セメント比・水結合材比（BR26.3）', () => {
  const ratios = (values: MixTableValue[]) => {
    const r = note('A', [], null, values);
    return [r.waterCementRatio, r.waterBinderRatio];
  };

  it('水 165、セメント 330 → 水セメント比 50.0。混和材がなければ、水結合材比は空欄', () => {
    expect(ratios([mv(1, 1, '330'), mv(2, 3, '165')])).toEqual(['50.0', null]);
  });

  it('混和材（①②）の合計を足して水結合材比を作る: 165 ÷ (330 ＋ 40 ＋ 20) ＝ 42.3', () => {
    const values = [mv(1, 1, '330'), mv(2, 2, '40'), mv(3, 2, '20'), mv(4, 3, '165')];
    expect(ratios(values)).toEqual(['50.0', '42.3']);
  });

  it('丸めは 0 から遠ざかる向き: 1 ÷ 3 → 33.3、2 ÷ 3 → 66.7、5 ÷ 8 → 62.5', () => {
    expect(ratios([mv(1, 1, '3'), mv(2, 3, '1')])[0]).toBe('33.3');
    expect(ratios([mv(1, 1, '3'), mv(2, 3, '2')])[0]).toBe('66.7');
    expect(ratios([mv(1, 1, '8'), mv(2, 3, '5')])[0]).toBe('62.5');
    expect(ratios([mv(1, 1, '1.5'), mv(2, 3, '1.0'), mv(3, 2, '0.5')])).toEqual(['66.7', '50.0']);
  });

  it('水が空欄（ビンがない）なら、どちらも空欄', () => {
    expect(ratios([mv(1, 1, '330'), mv(2, 2, '40')])).toEqual([null, null]);
  });

  it('セメントがない・0 なら水セメント比は空欄。セメントがなくても、混和材があれば、0 として足して水結合材比を出す', () => {
    expect(ratios([mv(1, 1, '0'), mv(2, 3, '165')])).toEqual([null, null]);
    expect(ratios([mv(2, 3, '165'), mv(3, 2, '55')])).toEqual([null, '300.0']);
  });

  it('混和材の合計が 0 なら、水結合材比は空欄（セメントだけでは出さない）', () => {
    expect(ratios([mv(1, 1, '330'), mv(2, 2, '0'), mv(3, 3, '165')])).toEqual(['50.0', null]);
  });

  it('列に入らない混和材（3 つ目）は、合計に入れない', () => {
    const values = [
      mv(1, 1, '300'),
      mv(2, 2, '10'),
      mv(3, 2, '20'),
      mv(4, 2, '1000'),
      mv(5, 3, '150'),
    ];
    expect(ratios(values)).toEqual(['50.0', '45.5']);
  });
});

describe('配合表の文字（BR26.4）', () => {
  it('列の割り当てに従い、ビンの桁の固定桁の文字にする。区分・列の順', () => {
    const values = [
      mv(8, 5, '1.5', 2),
      mv(4, 4, '337'),
      mv(5, 4, '295.05', 1),
      mv(1, 1, '0.00005', 4),
    ];
    expect(note('A', [], null, values).mixTable).toEqual([
      { binNumber: 1, category: 1, slot: 1, tableUnitQuantity: '0.00005', displayText: '0.0001' },
      { binNumber: 4, category: 4, slot: 1, tableUnitQuantity: '337', displayText: '337' },
      { binNumber: 5, category: 4, slot: 2, tableUnitQuantity: '295.05', displayText: '295.1' },
      { binNumber: 8, category: 5, slot: 1, tableUnitQuantity: '1.5', displayText: '1.50' },
    ]);
  });

  it('列に入らないビンは、mixTable に入れない', () => {
    const values = [mv(1, 1, '300'), mv(2, 1, '5')];
    expect(note('A', [], null, values).mixTable.map((r) => r.binNumber)).toEqual([1]);
  });

  it('入力の並びを入れ替えても同じ結果。入力は書き換えない', () => {
    const values = Object.freeze([mv(2, 3, '165'), mv(1, 1, '330'), mv(3, 2, '40')]);
    const first = note('A', [], '普通 21-15-20 N', values as MixTableValue[]);
    expect(note('A', [], '普通 21-15-20 N', [...values].reverse())).toEqual(first);
    expect(values[0]?.tableUnitQuantity).toBe('165');
  });
});

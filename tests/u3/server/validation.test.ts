import { describe, expect, it } from 'vitest';
import type { Issue } from '../../../src/server/master/fieldChecks.ts';
import type { Bin, MixBinLine } from '../../../src/server/master/types.ts';
import {
  validateBinFields,
  validateBinNumber,
  validateCode,
  validateCompany,
  validateContractFields,
  validateCriteria,
  validateMixHeader,
} from '../../../src/server/master/validateMasterInput.ts';
import { validateMixLines } from '../../../src/server/master/validateMixLines.ts';

function issuesOf(result: { ok: boolean; issues?: readonly Issue[] }): Issue[] {
  return [...(result.issues ?? [])];
}

const fields = (result: { ok: boolean; issues?: readonly Issue[] }): string[] =>
  issuesOf(result).map((i) => i.field);

const validContract = {
  contractorName: 'テスト施工',
  siteName: 'テスト現場',
  siteAddress: '',
  phone: '03-0000-0000',
  remarks: '',
};

describe('契約の入力の検査（BR11.1・BR10.3）', () => {
  it('正しい入力は、前後の空白を除いて通る', () => {
    const result = validateContractFields({ ...validContract, contractorName: '  テスト施工  ' });
    expect(result).toMatchObject({ ok: true, value: { contractorName: 'テスト施工' } });
  });

  it('必須の項目が空だと、旧システムの文で誤りになる。誤りは欄ごとにすべて集める', () => {
    const result = validateContractFields({ contractorName: ' ', siteName: '' });
    expect(issuesOf(result)).toEqual([
      { field: 'contractorName', message: '施工者名を入力してください。' },
      { field: 'siteName', message: '現場名を入力してください。' },
    ]);
  });

  it('文字数の上限を超えると、文字数の文になる', () => {
    const result = validateContractFields({ ...validContract, siteName: 'あ'.repeat(51) });
    expect(issuesOf(result)).toEqual([
      { field: 'siteName', message: '現場名は 50 文字以内で入力してください。' },
    ]);
    expect(validateContractFields({ ...validContract, siteName: 'あ'.repeat(50) }).ok).toBe(true);
  });

  it('電話は半角数字とハイフンだけ', () => {
    const result = validateContractFields({ ...validContract, phone: '０３-１' });
    expect(issuesOf(result)).toEqual([
      { field: 'phone', message: '電話は半角数字とハイフンで入力してください。' },
    ]);
  });

  it('備考 201 文字・住所 101 文字は誤り', () => {
    const result = validateContractFields({
      ...validContract,
      remarks: 'あ'.repeat(201),
      siteAddress: 'あ'.repeat(101),
    });
    expect(fields(result)).toEqual(['siteAddress', 'remarks']);
  });
});

describe('コードの検査（契約コード・配合番号）', () => {
  it.each(['C0001', 'ab-12', 'A'])('通る: %s', (code) => {
    expect(validateCode('契約コード', 'contractCode', code).ok).toBe(true);
  });

  it('空・全角・記号・11 文字は、それぞれの文で誤りになる', () => {
    expect(issuesOf(validateCode('契約コード', 'contractCode', ''))[0]?.message).toBe(
      '契約コードを入力してください。',
    );
    expect(issuesOf(validateCode('契約コード', 'contractCode', 'ＡＢ'))[0]?.message).toBe(
      '契約コードは半角英数字とハイフンで入力してください。',
    );
    expect(validateCode('契約コード', 'contractCode', 'A_1').ok).toBe(false);
    expect(issuesOf(validateCode('契約コード', 'contractCode', 'A'.repeat(11)))[0]?.message).toBe(
      '契約コードは 10 文字以内で入力してください。',
    );
  });
});

describe('配合の見出しの検査（BR12.1）', () => {
  const valid = { mixName: 'テスト配合', volumeSurcharge: '1.015' };

  it('最小の入力で通る。空欄の任意の項目は null と空の文字', () => {
    expect(validateMixHeader(valid)).toMatchObject({
      ok: true,
      value: { designStrength: null, fineAggregateRatio: null, cementType: '' },
    });
  });

  it('容積割増は必須で、0 より大きい', () => {
    expect(issuesOf(validateMixHeader({ mixName: 'テスト配合' }))[0]).toEqual({
      field: 'volumeSurcharge',
      message: '容積割増を入力してください。',
    });
    expect(issuesOf(validateMixHeader({ ...valid, volumeSurcharge: '0' }))[0]?.message).toBe(
      '容積割増は 0 より大きい値を入力してください。',
    );
    expect(issuesOf(validateMixHeader({ ...valid, volumeSurcharge: '0.000' }))[0]?.message).toBe(
      '容積割増は 0 より大きい値を入力してください。',
    );
  });

  it('容積割増は整数 1 桁・小数 3 桁まで', () => {
    expect(validateMixHeader({ ...valid, volumeSurcharge: '1.0155' }).ok).toBe(false);
    expect(validateMixHeader({ ...valid, volumeSurcharge: '10.1' }).ok).toBe(false);
    expect(issuesOf(validateMixHeader({ ...valid, volumeSurcharge: '1e1' }))[0]?.message).toBe(
      '容積割増は整数 1 桁、小数 3 桁以内の数値で入力してください。',
    );
  });

  it('先頭の不要な 0 は直して通す（`01.5` は `1.5`）', () => {
    expect(validateMixHeader({ ...valid, volumeSurcharge: '01.5' })).toMatchObject({
      ok: true,
      value: { volumeSurcharge: '1.5' },
    });
  });

  it('細骨材率は 0〜100、小数 1 桁まで', () => {
    expect(validateMixHeader({ ...valid, fineAggregateRatio: '100' }).ok).toBe(true);
    expect(validateMixHeader({ ...valid, fineAggregateRatio: '100.1' }).ok).toBe(false);
    expect(validateMixHeader({ ...valid, fineAggregateRatio: '45.55' }).ok).toBe(false);
    expect(validateMixHeader({ ...valid, fineAggregateRatio: '' }).ok).toBe(true);
  });

  it('呼び強度・スランプ・最大寸法は 3 桁までの整数', () => {
    expect(validateMixHeader({ ...valid, designStrength: 1000 }).ok).toBe(false);
    expect(validateMixHeader({ ...valid, slump: 1.5 }).ok).toBe(false);
    expect(validateMixHeader({ ...valid, maxAggregateSize: 999 }).ok).toBe(true);
  });
});

describe('計量ビンの入力の検査（BR14.1）', () => {
  const valid = { category: 4, materialName: 'テスト材料', binSymbol: 'S1', decimalPlaces: 0 };

  it('通る。使用の既定は「使用する」', () => {
    expect(validateBinFields(valid)).toMatchObject({ ok: true, value: { isInUse: true } });
  });

  it('ビン番号は 1〜13 の整数', () => {
    expect(validateBinNumber(1).ok).toBe(true);
    expect(validateBinNumber(13).ok).toBe(true);
    expect(validateBinNumber(0).ok).toBe(false);
    expect(validateBinNumber(14).ok).toBe(false);
    expect(validateBinNumber(undefined).ok).toBe(false);
    expect(validateBinNumber(2.5).ok).toBe(false);
  });

  it('区分は 1〜6、小数桁は 0〜4 で、必須', () => {
    expect(fields(validateBinFields({ ...valid, category: 7 }))).toEqual(['category']);
    expect(fields(validateBinFields({ ...valid, decimalPlaces: 5 }))).toEqual(['decimalPlaces']);
    expect(fields(validateBinFields({ materialName: 'テスト材料', binSymbol: 'S1' }))).toEqual([
      'category',
      'decimalPlaces',
    ]);
  });

  it('ビン記号は半角英数字 5 文字以内', () => {
    expect(fields(validateBinFields({ ...valid, binSymbol: 'ABCDEF' }))).toEqual(['binSymbol']);
    expect(issuesOf(validateBinFields({ ...valid, binSymbol: 'A-1' }))[0]?.message).toBe(
      'ビン記号は半角英数字で入力してください。',
    );
    expect(fields(validateBinFields({ ...valid, materialName: 'あ'.repeat(21) }))).toEqual([
      'materialName',
    ]);
  });
});

describe('会社名・工場名と、基準・差の桁の検査（BR15.1・BR15.3）', () => {
  it('会社名・工場名は、どちらも空欄にできる', () => {
    expect(validateCompany({})).toMatchObject({
      ok: true,
      value: { companyName: '', factoryName: '' },
    });
    expect(fields(validateCompany({ companyName: 'あ'.repeat(51) }))).toEqual(['companyName']);
  });

  const criteria = {
    cementThreshold: '1',
    admixtureThreshold: '2',
    waterThreshold: '1',
    fineAggregateThreshold: '3',
    coarseAggregateThreshold: '3',
    chemicalThreshold: '3',
    differenceDigits: 0,
  };

  it('基準 6 つと差の桁が通る', () => {
    expect(validateCriteria(criteria).ok).toBe(true);
  });

  it('基準は空欄・マイナス・桁あふれが誤り。誤りは欄ごと', () => {
    const result = validateCriteria({
      ...criteria,
      cementThreshold: '',
      waterThreshold: '-1',
      chemicalThreshold: '1000',
      differenceDigits: 3,
    });
    expect(fields(result)).toEqual([
      'cementThreshold',
      'waterThreshold',
      'chemicalThreshold',
      'differenceDigits',
    ]);
  });

  it('基準は小数 2 桁まで。0.25 は通る', () => {
    expect(validateCriteria({ ...criteria, waterThreshold: '0.25' }).ok).toBe(true);
    expect(validateCriteria({ ...criteria, waterThreshold: '0.255' }).ok).toBe(false);
  });
});

describe('ビン別の値の検査（BR13.2）', () => {
  const bins: Bin[] = [
    {
      binNumber: 3,
      category: 4,
      materialName: '細骨材A',
      binSymbol: 'S1',
      decimalPlaces: 0,
      isInUse: true,
    },
    {
      binNumber: 4,
      category: 4,
      materialName: '細骨材B',
      binSymbol: 'S2',
      decimalPlaces: 1,
      isInUse: true,
    },
  ];
  const context = { inUseBins: bins, savedLines: [] as MixBinLine[], withTable: true };

  it('正しい行が、ビン番号順に通る。先頭の不要な 0 は直る', () => {
    const result = validateMixLines(
      [
        { binNumber: 4, ratio: '60', unitQuantity: '012.5', tableUnitQuantity: '12.50' },
        { binNumber: 3, ratio: '40.0', unitQuantity: '007', tableUnitQuantity: null },
      ],
      context,
    );
    expect(result).toMatchObject({
      ok: true,
      value: [
        { binNumber: 3, ratio: '40.0', unitQuantity: '7', tableUnitQuantity: null },
        { binNumber: 4, ratio: '60', unitQuantity: '12.5', tableUnitQuantity: '12.50' },
      ],
    });
  });

  it('比率は 0 より大きく 100 以下・小数 1 桁。空欄は可', () => {
    const message =
      '細骨材Aの比率は 0 より大きく 100 以下の数値（小数1桁まで）を入力してください。空欄でもかまいません。';
    for (const ratio of ['0', '100.1', '33.33', '-1', 'abc']) {
      const result = validateMixLines([{ binNumber: 3, ratio }], context);
      expect(issuesOf(result)).toEqual([{ field: 'bins.3.ratio', message }]);
    }
    expect(validateMixLines([{ binNumber: 3, ratio: '100' }], context).ok).toBe(true);
    expect(validateMixLines([{ binNumber: 3, ratio: '' }], context).ok).toBe(true);
  });

  it('単位量は、整数 5 桁・小数はビンの小数桁まで（欄名にビン番号が付く）', () => {
    expect(fields(validateMixLines([{ binNumber: 3, unitQuantity: '100000' }], context))).toEqual([
      'bins.3.unitQuantity',
    ]);
    const decimal = validateMixLines([{ binNumber: 3, unitQuantity: '1.5' }], context);
    expect(issuesOf(decimal)[0]?.message).toBe(
      '細骨材Aの単位量は 5 桁以内の整数で入力してください。',
    );
    expect(validateMixLines([{ binNumber: 4, unitQuantity: '1.5' }], context).ok).toBe(true);
    expect(validateMixLines([{ binNumber: 4, unitQuantity: '1.55' }], context).ok).toBe(false);
  });

  it('保存済みと同じ単位量は、小数桁を超えていても誤りにしない', () => {
    const saved: MixBinLine[] = [
      {
        mixNumber: 'M001',
        binNumber: 3,
        ratio: null,
        unitQuantity: '1.50',
        tableUnitQuantity: null,
      },
    ];
    const withSaved = { ...context, savedLines: saved };
    expect(validateMixLines([{ binNumber: 3, unitQuantity: '1.5' }], withSaved).ok).toBe(true);
    expect(validateMixLines([{ binNumber: 3, unitQuantity: '1.6' }], withSaved).ok).toBe(false);
  });

  it('マスタにない・使用中でない・重複したビン番号は誤り（欄名にビン番号）', () => {
    const result = validateMixLines(
      [{ binNumber: 9 }, { binNumber: 3 }, { binNumber: 3 }],
      context,
    );
    expect(fields(result)).toEqual(['bins.9.binNumber', 'bins.3.binNumber']);
  });

  it('配合表単位量は、書式を調べる。反映のとき（withTable: false）は受け取らない', () => {
    expect(fields(validateMixLines([{ binNumber: 3, tableUnitQuantity: 'x' }], context))).toEqual([
      'bins.3.tableUnitQuantity',
    ]);
    const without = validateMixLines([{ binNumber: 3, tableUnitQuantity: 'x' }], {
      ...context,
      withTable: false,
    });
    expect(without).toMatchObject({ ok: true, value: [{ tableUnitQuantity: null }] });
  });
});

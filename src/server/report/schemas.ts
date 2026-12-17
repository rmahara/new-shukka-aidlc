import { z } from 'zod';
import { failureResultSchema, resultOf } from '../http/schemas.ts';

// 応答の中身の形は、サーバー・画面・突き合わせの契約（src/shared/report.ts）。ここでは z.unknown() とし、
// 入力の検査は、手で行う（条件の誤りを、全欄まとめて、C0 の形で返すため）。
export const reportValue = z.unknown();

export function reportResponses(failures: readonly number[]): Record<number, z.ZodType> {
  return {
    200: resultOf(reportValue),
    ...Object.fromEntries(failures.map((code) => [code, failureResultSchema])),
  };
}

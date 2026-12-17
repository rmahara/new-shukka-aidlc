// u7 の定数（reliability-design・performance-design）。上限の誤りの文は、rules.md BR61.1・BR65.3 の文のとおり。

/** 条件に合う伝票の上限（BR61.1）。 */
export const MAX_SLIPS = 500;
/** 条件に合うバッチの上限。 */
export const MAX_BATCHES = 2000;
/** 全ページ数の上限。 */
export const MAX_PAGES = 1000;
/** 納入書で、同じ予定の伝票の上限（u2 の受け入れの上限）。 */
export const MAX_PLAN_SLIPS = 200;
/** query の 1 項目の文字数の上限（前後の空白を除く前に調べる）。 */
export const MAX_QUERY_VALUE_LENGTH = 32;
/** 作れなかった伝票を、記録・応答に出す件数。 */
export const MAX_FAILED_SLIPS = 5;
/** 遅い帳票（NFR8.66）。 */
export const SLOW_REPORT_MS = 5000;
export const SLOW_REPORT_MAX_SLIPS = 100;

export const SLIPS_LIMIT_MESSAGE =
  '条件に合う出荷実績が 500 件を超えています。出荷日・出荷No の範囲を狭めてください。';
export const BATCHES_LIMIT_MESSAGE =
  '条件に合うバッチが 2000 件を超えています。出荷日・出荷No の範囲を狭めてください。';
export const PAGES_LIMIT_MESSAGE =
  '帳票のページ数が 1000 ページを超えています。出荷日・出荷No の範囲を狭めてください。';
export const PLAN_SLIPS_LIMIT_MESSAGE = '同じ予定の伝票が 200 件を超えるため、累計を出せません。';

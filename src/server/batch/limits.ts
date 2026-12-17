/** バッチの書き込みの本文の上限（64KB。NFR8.52）。u1 の BODY_LIMIT_BYTES（1MB）より小さい。 */
export const BATCH_BODY_LIMIT_BYTES = 64 * 1024;
/** 明細の行数の上限（計量ビンの番号の最大）。 */
export const MAX_BATCH_LINES = 13;
/** 数値の欄の文字数の上限。 */
export const MAX_NUMBER_TEXT_LENGTH = 32;

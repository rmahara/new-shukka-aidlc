/** 予定の書き込みの本文の上限（64KB。NFR8.38）。u1 の BODY_LIMIT_BYTES（1MB）より小さい。 */
export const PLAN_BODY_LIMIT_BYTES = 64 * 1024;

/** 記録に出すキーの最大の長さ（本文の値を記録に流さないため、長い値は切る）。 */
export const MAX_KEY_LOG_LENGTH = 32;

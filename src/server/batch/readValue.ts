import type { Result } from '../../shared/result.ts';

/**
 * 他のユニットの読み出しの結果から、値を取り出す。失敗は隠さず、想定外の失敗として投げる（空の一覧にしない）。
 * 文に入力の値は入れない。投げた失敗は、経路の記録で固定の文になり、応答に内部の情報は出ない。
 */
export function valueOrThrow<T>(result: Result<T>, what: string): T {
  if (!result.ok || result.value === null) {
    throw new Error(`${what}を読み出せませんでした`);
  }
  return result.value;
}

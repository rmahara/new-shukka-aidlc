import type { KeyboardEvent } from 'react';

const FIELD_SELECTOR =
  'input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]), select, textarea';
/** 最後の欄で Enter を押したとき、フォーカスを移す登録ボタンの目印。 */
export const SUBMIT_MARK = 'data-enter-submit';

const IME_PROCESSING_KEY_CODE = 229;

function isMovable(element: HTMLElement): boolean {
  const control = element as HTMLInputElement;
  return !control.disabled && !control.readOnly;
}

/**
 * Enter で次の入力欄へ移る（C10 EnterNavigation。BR3.5）。入力欄の並びを囲む要素の onKeyDown に付ける。
 * - 登録は送信しない。最後の欄では、SUBMIT_MARK のついた登録ボタンへ移る。
 * - ボタンの上の Enter は、そのボタンの操作（何もしない）。複数行の欄の Enter は改行。
 * - 日本語の変換中（確定前）の Enter は、変換の確定として扱い、移らない。
 * - プルダウンの Enter は、選択の確定として、次の欄へ移る。
 * サーバーを呼ばず、同期で終わる（NFR3.2）。
 */
export function onEnterMoveKeyDown(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Enter') return;
  if (event.nativeEvent.isComposing || event.keyCode === IME_PROCESSING_KEY_CODE) return;
  const target = event.target as HTMLElement;
  if (target instanceof HTMLTextAreaElement) return;
  if (!target.matches(FIELD_SELECTOR)) return;

  event.preventDefault();
  const fields = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(FIELD_SELECTOR),
  ).filter(isMovable);
  const next = fields[fields.indexOf(target) + 1];
  if (next !== undefined) {
    next.focus();
    return;
  }
  event.currentTarget.querySelector<HTMLElement>(`[${SUBMIT_MARK}]`)?.focus();
}

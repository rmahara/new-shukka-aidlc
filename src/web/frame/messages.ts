import type { Result } from '../../shared/result.ts';

export type MessageKind = 'success' | 'error' | 'warning' | 'info';

export interface FrameMessage {
  readonly kind: MessageKind;
  readonly text: string;
}

/** Result の errors・warnings を、そのままメッセージ欄の表示に直す（C10 MessageArea）。 */
export function messagesFromResult(result: Result<unknown>): readonly FrameMessage[] {
  const errors = result.errors.map((e): FrameMessage => ({ kind: 'error', text: e.message }));
  const warnings = result.warnings.map((w): FrameMessage => ({ kind: 'warning', text: w.message }));
  return [...errors, ...warnings];
}

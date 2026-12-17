import type { ReactNode } from 'react';
import type { MessageKind } from './messages.ts';

interface KindView {
  readonly icon: string;
  readonly label: string;
  readonly role: 'status' | 'alert';
}

// 色に加えて、アイコンと文字（ラベル）を必ず付ける（BR3.8・NFR4.2）。
const VIEWS: Readonly<Record<MessageKind, KindView>> = {
  success: { icon: '✔', label: '成功', role: 'status' },
  error: { icon: '✖', label: 'エラー', role: 'alert' },
  warning: { icon: '▲', label: '警告', role: 'status' },
  info: { icon: 'ℹ', label: 'お知らせ', role: 'status' },
};

export interface StatusMessageProps {
  readonly kind: MessageKind;
  readonly children: ReactNode;
  readonly testId?: string;
}

export function StatusMessage({ kind, children, testId }: StatusMessageProps) {
  const view = VIEWS[kind];
  return (
    <div
      className={`status-message status-${kind}`}
      role={view.role}
      data-testid={testId ?? `status-${kind}`}
    >
      <span className="status-icon" aria-hidden="true">
        {view.icon}
      </span>
      <span className="status-label">{view.label}:</span>{' '}
      <span className="status-text">{children}</span>
    </div>
  );
}

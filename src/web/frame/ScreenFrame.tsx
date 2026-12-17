import type { ReactNode } from 'react';
import { StatusMessage } from './StatusMessage.tsx';
import type { FrameMessage } from './messages.ts';

export interface ScreenFrameProps {
  /** 画面名。 */
  readonly title: string;
  readonly userName: string;
  /** 利用者名の横に出す権限の表示（例: 管理者）。 */
  readonly roleLabel?: string;
  /** メニュー（S-1）では出さない。 */
  readonly showMenuButton?: boolean;
  readonly onMenu: () => void;
  readonly onLogout: () => void;
  readonly messages?: readonly FrameMessage[];
  readonly children: ReactNode;
}

/**
 * 共通の枠（C10 PageFrame + MessageArea）。上部の帯（画面名・利用者名・「メニューへ」・「ログアウト」）と、
 * 同じ場所のメッセージ欄。「メニューへ」と「ログアウト」は、全画面で同じ位置・同じ名前。
 */
export function ScreenFrame({
  title,
  userName,
  roleLabel,
  showMenuButton = true,
  onMenu,
  onLogout,
  messages = [],
  children,
}: ScreenFrameProps) {
  return (
    <div className="screen-frame">
      <header className="screen-band">
        <h1 className="screen-title" data-testid="screen-title">
          {title}
        </h1>
        <div className="screen-band-actions">
          <span className="screen-user" data-testid="screen-user">
            {userName}
            {roleLabel === undefined ? '' : `（${roleLabel}）`}
          </span>
          {showMenuButton ? (
            <button type="button" className="btn" data-testid="frame-menu" onClick={onMenu}>
              メニューへ
            </button>
          ) : null}
          <button type="button" className="btn" data-testid="frame-logout" onClick={onLogout}>
            ログアウト
          </button>
        </div>
      </header>
      <div className="message-area" data-testid="message-area" aria-live="polite">
        {messages.map((m, index) => (
          <StatusMessage key={`${m.kind}-${index}`} kind={m.kind}>
            {m.text}
          </StatusMessage>
        ))}
      </div>
      <main className="screen-body">{children}</main>
    </div>
  );
}

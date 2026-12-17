import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { Result } from '../../shared/result.ts';
import { useAuth } from '../auth/AuthContext.ts';
import type { ListState } from '../frame/ListStates.tsx';
import { messagesFromResult } from '../frame/messages.ts';
import type { FrameMessage } from '../frame/messages.ts';
import { useLeaveWarning } from '../frame/useLeaveWarning.tsx';

const ROLE_LABELS = { administrator: '管理者', general: '一般' } as const;

export interface MasterScreen {
  /** 管理者か。一般の利用者は、見るだけ（BR10.1）。 */
  readonly isAdmin: boolean;
  /** API の結果を受けて、unauthenticated ならログイン画面へ移る。結果はそのまま返す。 */
  call<T>(pending: Promise<Result<T>>): Promise<Result<T>>;
  readonly messages: readonly FrameMessage[];
  setMessages(messages: readonly FrameMessage[]): void;
  /** 失敗（と警告）をメッセージ欄に出す。 */
  showResult(result: Result<unknown>): void;
  success(text: string): void;
}

/** マスタ 4 画面に共通の準備: 権限・メッセージ欄・API の呼び出し。 */
export function useMasterScreen(): MasterScreen {
  const { me, reportResult } = useAuth();
  const [messages, setMessages] = useState<readonly FrameMessage[]>([]);

  const call = useCallback(
    async <T>(pending: Promise<Result<T>>): Promise<Result<T>> => {
      const result = await pending;
      reportResult(result);
      return result;
    },
    [reportResult],
  );

  return {
    isAdmin: me.role === 'administrator',
    call,
    messages,
    setMessages,
    showResult: (result) => setMessages(messagesFromResult(result)),
    success: (text) => setMessages([{ kind: 'success', text }]),
  };
}

export interface MasterFrame {
  readonly frameProps: {
    readonly userName: string;
    readonly roleLabel: string;
    readonly onMenu: () => void;
    readonly onLogout: () => void;
  };
  readonly leaveDialog: ReactNode;
}

/** 画面の枠の部品: 「メニューへ」「ログアウト」。入力の途中なら、移る前に確認する。 */
export function useMasterFrame(dirty: boolean): MasterFrame {
  const { me, logout } = useAuth();
  const navigate = useNavigate();
  const leave = useLeaveWarning(dirty);
  return {
    frameProps: {
      userName: me.userName,
      roleLabel: ROLE_LABELS[me.role],
      onMenu: () => leave.requestLeave(() => void navigate('/')),
      onLogout: () => leave.requestLeave(() => void logout()),
    },
    leaveDialog: leave.dialog,
  };
}

export interface MasterList<T> {
  readonly state: ListState;
  readonly rows: readonly T[];
  readonly errorMessage: string;
  /** 一覧を読み直す。silent のときは、「読み込み中」を出さない（保存のあと）。 */
  reload(silent?: boolean): void;
}

/** 一覧を読む（3 つの状態: 読み込み中・0 件・失敗）。 */
export function useMasterList<T>(load: () => Promise<Result<readonly T[]>>): MasterList<T> {
  const { reportResult } = useAuth();
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<ListState>('loading');
  const [rows, setRows] = useState<readonly T[]>([]);
  const [errorMessage, setErrorMessage] = useState('');

  const run = useEffectEvent(() => load());
  const report = useEffectEvent((result: Result<unknown>) => reportResult(result));

  useEffect(() => {
    let cancelled = false;
    void run().then((result) => {
      if (cancelled) return;
      report(result);
      if (result.ok && result.value !== null) {
        setRows(result.value);
        setState(result.value.length === 0 ? 'empty' : 'ready');
      } else {
        setErrorMessage(result.errors[0]?.message ?? '');
        setState('error');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  const reload = useCallback((silent = false) => {
    if (!silent) setState('loading');
    setVersion((v) => v + 1);
  }, []);

  return { state, rows, errorMessage, reload };
}

import { useEffect, useEffectEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { DeliveryNote } from '../../shared/report.ts';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import { StatusMessage } from '../frame/StatusMessage.tsx';
import { checkDate } from '../frame/inputChecks.ts';
import '../master/master.css';
import { useMasterFrame, useMasterScreen } from '../master/useMasterScreen.ts';
import { getDeliveryNote } from './api.ts';
import type { DeliveryTarget } from './api.ts';
import { DeliveryNoteSheet } from './DeliveryNoteSheet.tsx';
import { PaperPage } from './PaperPage.tsx';
import { PAPERS } from './paper.ts';
import type { Zoom } from './paper.ts';
import { ZoomSelect } from './PreviewPane.tsx';
import './report.css';
import { NO_TARGET_MESSAGE, NOTE_FAILED_MESSAGE } from './reportChecks.ts';

type NoteState =
  | { readonly kind: 'creating' }
  | { readonly kind: 'shown'; readonly note: DeliveryNote }
  | { readonly kind: 'notFound'; readonly message: string }
  | { readonly kind: 'failed'; readonly message: string };

const SLIPS_PATH = '/slips';
const LIMITS = { shipNo: 999, branchNo: 99, slipNo: 999 } as const;

function inRange(text: string | null, max: number): text is string {
  if (text === null || !/^\d{1,3}$/.test(text)) return false;
  const value = Number(text);
  return value >= 1 && value <= max;
}

/** 経路のクエリから、伝票のキーを取り出す。そろわない・形が正しくなければ null（サーバーは呼ばない。BR66.2）。 */
export function readTarget(params: URLSearchParams): DeliveryTarget | null {
  const shipDate = params.get('shipDate');
  const shipNo = params.get('shipNo');
  const branchNo = params.get('branchNo');
  const slipNo = params.get('slipNo');
  if (shipDate === null || !checkDate('shipDate', shipDate).ok) return null;
  if (!inRange(shipNo, LIMITS.shipNo) || !inRange(branchNo, LIMITS.branchNo)) return null;
  if (!inRange(slipNo, LIMITS.slipNo)) return null;
  return { shipDate, shipNo, branchNo, slipNo };
}

const CREATING: NoteState = { kind: 'creating' };

function useNote(target: DeliveryTarget | null) {
  const screen = useMasterScreen();
  // 状態は、どのキーの結果かを持つ。キーが変わったら、前の結果は出さず「作成中」に戻る。
  const [loaded, setLoaded] = useState<{ key: string; state: NoteState } | null>(null);
  const { call } = screen;
  const shipDate = target?.shipDate;
  const shipNo = target?.shipNo;
  const branchNo = target?.branchNo;
  const slipNo = target?.slipNo;
  const key = `${shipDate}/${shipNo}/${branchNo}/${slipNo}`;
  const state = loaded !== null && loaded.key === key ? loaded.state : CREATING;
  const setState = useEffectEvent((next: NoteState) => setLoaded({ key, state: next }));
  const [version, setVersion] = useState(0);
  const fetchNote = useEffectEvent(() => {
    if (shipDate === undefined || shipNo === undefined) return undefined;
    if (branchNo === undefined || slipNo === undefined) return undefined;
    return call(getDeliveryNote({ shipDate, shipNo, branchNo, slipNo }));
  });
  useEffect(() => {
    let cancelled = false;
    void fetchNote()?.then((result) => {
      if (cancelled) return;
      if (result.ok && result.value !== null) {
        setState({ kind: 'shown', note: result.value });
        return;
      }
      const first = result.errors[0];
      const message = first?.message ?? NOTE_FAILED_MESSAGE;
      setState(
        first?.kind === 'not_found' ? { kind: 'notFound', message } : { kind: 'failed', message },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [version, shipDate, shipNo, branchNo, slipNo]);
  const reload = () => {
    setLoaded({ key, state: CREATING });
    setVersion((v) => v + 1);
  };
  return { screen, state, reload };
}

function BackButton({ onBack }: { readonly onBack: () => void }) {
  return (
    <button type="button" className="btn" data-testid="action-back" onClick={onBack}>
      出荷実績へ戻る
    </button>
  );
}

function Body({
  state,
  onRetry,
  zoom,
}: {
  readonly state: NoteState;
  readonly onRetry: () => void;
  readonly zoom: Zoom;
}) {
  if (state.kind === 'creating') {
    return (
      <p className="list-state" role="status" data-testid="note-creating">
        作成中です…
      </p>
    );
  }
  if (state.kind === 'notFound') {
    return (
      <StatusMessage kind="error" testId="note-not-found">
        {state.message}
      </StatusMessage>
    );
  }
  if (state.kind === 'failed') {
    return (
      <div data-testid="note-failed">
        <StatusMessage kind="error">{NOTE_FAILED_MESSAGE}</StatusMessage>
        <p>{state.message}</p>
        <button type="button" className="btn" data-testid="note-retry" onClick={onRetry}>
          もう一度読む
        </button>
      </div>
    );
  }
  return (
    <PaperPage kind="deliveryNote" zoom={zoom} testId="paper">
      <DeliveryNoteSheet note={state.note} />
    </PaperPage>
  );
}

/** S-5a 納入書。出荷実績（S-3）の「納入書」から、伝票のキーを付けて開く。A5 横・1 ページ。 */
export default function DeliveryNoteScreen() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const target = readTarget(params);
  const { screen, state, reload } = useNote(target);
  const frame = useMasterFrame(false);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const back = () => void navigate(SLIPS_PATH);
  return (
    <ScreenFrame title="納入書" {...frame.frameProps} messages={screen.messages}>
      <div className="delivery-note-screen" data-testid="delivery-note-screen">
        <style>{PAPERS.deliveryNote.pageRule}</style>
        <div className="report-toolbar">
          <BackButton onBack={back} />
          {target === null ? null : <ZoomSelect zoom={zoom} onChange={setZoom} />}
          <button
            type="button"
            className="btn"
            data-testid="action-print"
            disabled={target === null || state.kind !== 'shown'}
            onClick={() => window.print()}
          >
            印刷
          </button>
        </div>
        {target === null ? (
          <StatusMessage kind="info" testId="note-no-target">
            {NO_TARGET_MESSAGE}
          </StatusMessage>
        ) : (
          <Body state={state} onRetry={reload} zoom={zoom} />
        )}
        {frame.leaveDialog}
      </div>
    </ScreenFrame>
  );
}

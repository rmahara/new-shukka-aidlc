import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import { StatusMessage } from '../frame/StatusMessage.tsx';
import '../master/master.css';
import { useMasterFrame, useMasterScreen } from '../master/useMasterScreen.ts';
import { ConditionForm } from './ConditionForm.tsx';
import { PAPERS } from './paper.ts';
import { PreviewPane } from './PreviewPane.tsx';
import './report.css';
import { NO_SLIPS_MESSAGE, REPORT_FAILED_MESSAGE } from './reportChecks.ts';
import { usePrintAll } from './usePrintAll.ts';
import { useUnitWeighing } from './useUnitWeighing.ts';
import type { Preview } from './useUnitWeighing.ts';

function PreviewFrame({
  preview,
  printingAll,
  onRetry,
}: {
  readonly preview: Preview;
  readonly printingAll: boolean;
  readonly onRetry: () => void;
}) {
  switch (preview.kind) {
    case 'creating':
      return (
        <p className="list-state" role="status" data-testid="preview-creating">
          作成中です…
        </p>
      );
    case 'empty':
      return (
        <StatusMessage kind="info" testId="preview-empty">
          {NO_SLIPS_MESSAGE}
        </StatusMessage>
      );
    case 'failed':
      return (
        <div className="report-failed" data-testid="preview-failed">
          <StatusMessage kind="error">{REPORT_FAILED_MESSAGE}</StatusMessage>
          <ul>
            {preview.messages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <button type="button" className="btn" data-testid="preview-retry" onClick={onRetry}>
            もう一度プレビュー
          </button>
        </div>
      );
    case 'shown':
      return <PreviewPane report={preview.report} printingAll={printingAll} />;
    default:
      return null;
  }
}

/** S-5 単位量計量印字記録。ログインした利用者なら使える。基準と差の桁を変えられるのは管理者だけ。 */
export default function UnitWeighingScreen() {
  const screen = useMasterScreen();
  const state = useUnitWeighing(screen);
  const frame = useMasterFrame(false);
  const { printingAll, print } = usePrintAll();
  const canPrint = state.preview.kind === 'shown';
  return (
    <ScreenFrame title="単位量計量印字記録" {...frame.frameProps} messages={screen.messages}>
      {/* 用紙の指定は固定の文字。この画面を開いているあいだだけ入れる（BR64.2）。 */}
      <style>{PAPERS.unitWeighing.pageRule}</style>
      {state.loadErrors.length > 0 ? (
        <div className="list-state list-error" role="alert" data-testid="load-error">
          {state.loadErrors.map((m) => (
            <p key={m}>
              <span aria-hidden="true">✖</span> エラー: {m}
            </p>
          ))}
          <button type="button" className="btn" data-testid="list-reload" onClick={state.reload}>
            再読み込み
          </button>
        </div>
      ) : null}
      <ConditionForm state={state} isAdmin={screen.isAdmin} canPrint={canPrint} onPrint={print} />
      <PreviewFrame
        preview={state.preview}
        printingAll={printingAll}
        onRetry={() => void state.createPreview()}
      />
      {frame.leaveDialog}
    </ScreenFrame>
  );
}

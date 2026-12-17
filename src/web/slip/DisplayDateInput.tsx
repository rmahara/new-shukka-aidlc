import { useState } from 'react';
import type { ResultError } from '../../shared/result.ts';
import { checkDate } from '../frame/inputChecks.ts';
import { TextField } from '../master/fields.tsx';

const FIELD = 'displayDateInput';

export interface DisplayDateInputProps {
  /** 実在する日付（2000〜2099 年）を受けて、その日の一覧と予定を読む。 */
  readonly onShow: (date: string) => Promise<void>;
}

/**
 * 表示する出荷日を、任意の日付で指定する（BR44.1。旧システムの日付選択に当たる）。
 * 伝票がまだない日（今日など）でも、その日の予定から登録できるようにするため。
 * 日付の誤りは、欄の誤りとして出す。
 */
export function DisplayDateInput({ onShow }: DisplayDateInputProps) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<readonly ResultError[]>([]);

  const show = () => {
    const checked = checkDate(FIELD, text.trim(), '出荷日');
    if (!checked.ok || checked.value === null) {
      setErrors(checked.errors);
      return;
    }
    setErrors([]);
    void onShow(checked.value);
  };

  return (
    <div className="slip-date-input">
      <TextField
        field={FIELD}
        label="出荷日を入力して表示（yyyy-MM-dd）"
        errors={errors}
        value={text}
        onChange={setText}
      />
      <button type="button" className="btn" data-testid="action-show-date" onClick={show}>
        この日を表示
      </button>
    </div>
  );
}

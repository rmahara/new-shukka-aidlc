// 開発用コマンドの終了コード（security-design §7）。表にない終了コードは足さない。
export const EXIT = {
  /** 成功。取り込み完了／突き合わせで差 0・全件を比べた。 */
  ok: 0,
  /** 差・欠落あり。 */
  differences: 1,
  /** 使い方・場所の拒否（何も書いていない）。 */
  usage: 2,
  /** データの失敗（取り込みは取り消し済み）。 */
  data: 3,
  /** 想定外（道具のバグ・I/O の失敗）。 */
  unexpected: 4,
  /** 差はないが、一部だけ比べた（FR9.3 は未達。成功ではない）。 */
  partial: 5,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** 「今日」の取得。差し替えられる部品（T31）。テストで日付を決める。 */
export type Today = () => string;

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/** サーバーを動かしている PC の現地の日付（yyyy-MM-dd。UTC ではない。BR35.1）。 */
export const localToday: Today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`;
};

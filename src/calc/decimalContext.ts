import Decimal from 'decimal.js';

// u2 専用に複製した 10 進の設定（T16・BR20.1）。decimal.js の全体の設定は、読まない・書かない。
// 精度は有効数字 28 桁、丸めは 0 から遠ざかる向き（負の数も、絶対値の大きい側へ）。
export const D = Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type Dec = Decimal;

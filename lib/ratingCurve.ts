/**
 * 偏差値の山(トナメ偏差値の面の絵柄)。
 *
 * トナメ偏差値は「平均 50・ばらつき 10」になるように計算している(lib/rrRatingCompute.ts)。
 * その山の形(正規分布)を細い棒で描き、自分の偏差値までの棒と、それより上の棒で色を分ける。
 * 実際のプレイヤーの人数を数えたグラフではない。画面(RatingFace)と共有画像(mypage)で同じ形を使う。
 */
export const CURVE_BARS = 48
const LO = 20, HI = 80

/** 各棒の高さ 0〜1(左が偏差値 20、右が 80) */
export const CURVE: readonly number[] = Array.from({ length: CURVE_BARS }, (_, i) => {
  const x = LO + ((HI - LO) * (i + 0.5)) / CURVE_BARS
  return Math.exp(-((x - 50) ** 2) / 200)
})

/** 左から何本が「自分の偏差値まで」か。数字でないとき(集計中など)は全部同じ色にする */
export function litBars(rating: number): number {
  if (!Number.isFinite(rating)) return CURVE_BARS
  return Math.max(0, Math.min(CURVE_BARS, Math.round(((rating - LO) / (HI - LO)) * CURVE_BARS)))
}

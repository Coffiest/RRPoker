import { memo, type ReactNode } from 'react'
import { CURVE, CURVE_BARS, litBars } from '@/lib/ratingCurve'

const bars = (from: number, to: number) =>
  CURVE.slice(from, to).map((h, i) => `M${(from + i) * 10 + 2} 100V${(100 - h * 100).toFixed(1)}h6V100z`).join('')

/** 偏差値の山。数字が数え上がる間も、棒の本数が変わったときだけ描き直す */
const Curve = memo(function Curve({ lit }: { lit: number }) {
  return (
    <svg aria-hidden="true" className="rating-curve" viewBox={`0 0 ${CURVE_BARS * 10} 100`} preserveAspectRatio="none">
      <path className="is-below" d={bars(0, lit)} />
      <path className="is-above" d={bars(lit, CURVE_BARS)} />
    </svg>
  )
})

/**
 * トナメ偏差値の面。偏差値を大きく見せる所は、どの画面でも必ずこれを使う(オーナー指示・2026-12-28)。
 * 模様(黄色い革の粒に、偏差値の山)・文字の大きさ・余白・並び(題 → 数字 → 順位)が 1 か所で決まる。
 *   left / right  上の行(端末のタイトル行)  children  題の上に置くもの(名前など)
 *   value         数字。成績が無いときは「集計中」など  note  数字の下の補足  after  数字の右(順位・増減)
 *   overlap       下にアイコンが重なる画面で、数字が隠れないよう下を空ける
 */
export default function RatingFace({ left = 'RATING / TOURNAMENT', right, children, value, pending, note, after, overlap, tutorial }: {
  left?: ReactNode; right?: ReactNode; children?: ReactNode; value: ReactNode; pending?: boolean
  note?: ReactNode; after?: ReactNode; overlap?: boolean; tutorial?: string
}) {
  return (
    <div data-tutorial={tutorial} className="on-yellow face-rating" style={{ padding: `16px clamp(16px, 5vw, 24px) ${overlap ? 56 : 24}px`, overflow: 'hidden' }}>
      <Curve lit={litBars(pending ? NaN : parseFloat(String(value)))} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 16 }}>
        <span className="tech-label" style={{ fontSize: 9, letterSpacing: '0.20em' }}>{left}</span>
        {right}
      </div>
      {children}
      <p className="term-prompt-arrow" style={{ fontFamily: 'var(--stack-mono)', fontSize: 11, fontWeight: 700, letterSpacing: '0.14em', marginBottom: 8 }}>トナメ偏差値</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12 }}>
        <p className={pending ? 'tech-num tech-caret' : 'k-hero-num'} style={pending ? { fontSize: 34, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.5px', color: '#fff' } : { color: '#fff' }}>{value}</p>
        {after}
      </div>
      {note && <p className="term-comment" style={{ fontFamily: 'var(--stack-mono)', fontSize: 10, marginTop: 8, lineHeight: 1.6, maxWidth: 240 }}>{note}</p>}
    </div>
  )
}

/** 偏差値の右に置く順位 */
export function RatingRank({ rank }: { rank: ReactNode }) {
  return (
    <p className="tech-num" style={{ marginBottom: 4, fontSize: 14, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap' }}>
      <span className="tech-label" style={{ fontSize: 9, marginRight: 8 }}>RANK</span>{rank}
    </p>
  )
}

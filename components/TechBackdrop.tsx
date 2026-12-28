'use client'

/**
 * 画面の下地。アイボリー(#FCF7DD)の地に方眼(ブループリント)。
 * 以前あった金色のにじみ(丸いぼかし)は、作り物っぽく見えるのでやめた(2026-12-28)。
 *
 * ログイン画面と同じ下地を、ホーム・マイページ・入出金でも使う。
 * 各画面で書くと必ずズレていくので、1か所にまとめて同じものを敷く。
 *
 * ヘッダーには方眼を敷かない。ヘッダーまで方眼にすると紙面全体が
 * うるさくなり、白いヘッダーとの境目も消えてしまうため。
 *
 * `position: fixed` で画面に貼り付けるので、スクロールしても方眼は動かない。
 * 内容より後ろ(zIndex: 0)に置き、指はすべて素通しにする。
 */
export default function TechBackdrop({ base = '#FCF7DD' }: { base?: string }) {
  return (
    <div
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'none', overflow: 'hidden', background: base }}
    >
      <div className="tech-grid" style={{ position: 'absolute', inset: 0, opacity: 0.6 }} />
    </div>
  )
}

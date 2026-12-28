/**
 * 画面の下地。アイボリーの地に、薄い波(.app-bg。オーナー支給の neat-parrot-45。2026-12-28 に方眼から差し替え)。
 *
 * 全画面で同じものを敷く(app/layout.tsx)。画面ごとに地の色・模様を塗らない。
 * ヘッダーやカードには敷かない。波は「ここは地」という印なので、面の上に使うと見分けがつかなくなる。
 *
 * `position: fixed` で画面に貼り付けるので、スクロールしても動かない(描き直しも起きない)。
 * 内容より後ろに置き、指はすべて素通しにする。
 */
export default function TechBackdrop() {
  return <div aria-hidden="true" className="app-bg" style={{ position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'none' }} />
}

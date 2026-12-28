/**
 * 画面の下地。アイボリーの革の粒に、上からの光(.app-bg。オーナー支給の modern-goat-58)。
 * 方眼・波は「ダサい」とのことでやめた(オーナー指示・2026-12-28)。くり返しの形が見える柄に戻さない。
 *
 * 全画面で同じものを敷く(app/layout.tsx)。画面ごとに地の色・模様を塗らない。
 * ヘッダーやカードには敷かない。カードは粒の無い明るい紙なので、地との違いで浮いて見える。
 *
 * `position: fixed` で画面に貼り付けるので、スクロールしても動かない(描き直しも起きない)。
 * 内容より後ろに置き、指はすべて素通しにする。
 */
export default function TechBackdrop() {
  return <div aria-hidden="true" className="app-bg" style={{ position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'none' }} />
}

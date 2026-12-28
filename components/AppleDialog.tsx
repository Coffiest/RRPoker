'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { pushOverlay } from '@/lib/overlayStack'
import { hapticAction } from '@/lib/haptics'

/**
 * 画面の中央に出る短い知らせと確認(2026-12-28)。
 * 読むだけの知らせ・「はい/いいえ」・一言の入力だけに使う。長い中身は AppleSheet へ。
 * 出るときは少し大きい所から収まり、消えるときは同じ道を戻る。ボタンは丸いカプセルを横に(3 つ以上なら縦に)並べる。
 */
export type DialogAction = {
  label: string
  onClick?: () => void | Promise<void>
  /** main = 黄色 / danger = 赤 / plain = 灰(やめる側) */
  kind?: 'main' | 'danger' | 'plain'
  disabled?: boolean
}

export default function AppleDialog({ open, onClose, icon, title, message, children, actions, zIndex = 2000, maxWidth = 320, dismissible = true, stack = false }: {
  open: boolean
  /** 外側を押した・Esc のとき。 */
  onClose: () => void
  icon?: React.ReactNode
  title: React.ReactNode
  message?: React.ReactNode
  children?: React.ReactNode
  actions?: DialogAction[]
  zIndex?: number
  maxWidth?: number
  /** false なら外側を押しても閉じない(承認待ち・処理中など) */
  dismissible?: boolean
  stack?: boolean
}) {
  const [mounted, setMounted] = useState(open)
  const shown = useRef({ icon, title, message, children, actions })
  if (open) shown.current = { icon, title, message, children, actions }
  if (open && !mounted) setMounted(true)

  useEffect(() => {
    if (open || !mounted) return
    const t = setTimeout(() => setMounted(false), 180)
    return () => clearTimeout(t)
  }, [open, mounted])

  const close = useRef(onClose)
  close.current = onClose
  const canClose = useRef(dismissible)
  canClose.current = dismissible
  useEffect(() => {
    if (!open) return
    const o = pushOverlay()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && canClose.current && o.isTop()) close.current() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); o.release() }
  }, [open])

  if (!mounted || typeof document === 'undefined') return null
  const c = shown.current
  const list = c.actions ?? []
  return createPortal(
    <div className={`a-dlg-wrap${open ? '' : ' is-out'}`} style={{ zIndex }} onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
      <div className="a-scrim" onClick={() => { if (dismissible && open) onClose() }} />
      <div role="alertdialog" aria-modal="true" aria-label={typeof c.title === 'string' ? c.title : undefined} className="a-dialog a-dlg" style={{ maxWidth }}>
        {c.icon != null && <div className="a-dlg-ico">{c.icon}</div>}
        <h2 className="a-dlg-t">{c.title}</h2>
        {c.message != null && <div className="a-dlg-m">{c.message}</div>}
        {c.children}
        {list.length > 0 && (
          <div className={`a-dlg-acts${stack || list.length > 2 ? ' is-stack' : ''}`}>
            {list.map(a => (
              <button key={a.label} type="button" disabled={a.disabled} className={`a-cap is-${a.kind ?? 'plain'}`}
                onClick={() => { if (a.kind === 'main' || a.kind === 'danger') hapticAction(); void a.onClick?.() }}>
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

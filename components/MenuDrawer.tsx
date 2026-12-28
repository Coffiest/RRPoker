'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, X } from 'lucide-react'
import { pushOverlay } from '@/lib/overlayStack'

export type MenuDrawerItem = { label: string; onClick: () => void; kind?: 'main' | 'red' }

/** 右から出るメニュー。同じ方向へ戻って閉じる。中身は設定アプリと同じ白い組。groups ごとに間を空ける。 */
export default function MenuDrawer({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: MenuDrawerItem[][] }) {
  const [mounted, setMounted] = useState(false)
  if (open && !mounted) setMounted(true)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    const o = pushOverlay()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && o.isTop()) close.current() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); o.release() }
  }, [open])
  if (!mounted || typeof document === 'undefined') return null
  return createPortal(
    <div className={`a-drawer-wrap${open ? '' : ' is-out'}`}>
      <div className="a-scrim" onClick={onClose} />
      <aside className="a-drawer" role="dialog" aria-modal="true" aria-label="メニュー" onTransitionEnd={() => { if (!open) setMounted(false) }}>
        <div className="a-sheet-nav" style={{ gridTemplateColumns: '44px minmax(0,1fr) 44px' }}>
          <span />
          <div className="a-sheet-ttl"><h2 className="term-prompt-arrow">メニュー</h2></div>
          <button type="button" className="a-round" onClick={onClose} aria-label="閉じる"><span><X strokeWidth={2.2} aria-hidden /></span></button>
        </div>
        <div className="a-sheet-body is-last">
          {groups.filter(g => g.length > 0).map((g, i) => (
            <div key={i} className="f-group">
              {g.map(item => (
                <button key={item.label} type="button" className={`f-row${item.kind ? ` is-${item.kind}` : ''}`} onClick={() => { onClose(); item.onClick() }}>
                  <span className="f-l">{item.label}</span>
                  {item.kind !== 'red' && <ChevronRight size={17} className="f-chev" aria-hidden />}
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>
    </div>,
    document.body,
  )
}

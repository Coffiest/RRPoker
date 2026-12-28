'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * 押した物のそばに出る吹き出し(説明・グラフの点の内訳・メニュー)。
 * 押した場所から広がり、同じ場所へ縮む(origin)。背景は暗くしない(流れを止めないため)。
 */
export default function Popover({ open, onClose, style, origin = 'top center', arrow, children, zIndex = 500, label }: {
  open: boolean
  onClose: () => void
  /** 画面に対する位置(top / left / right / bottom / width) */
  style: React.CSSProperties
  origin?: string
  /** 押した物の方向。三角を付ける。 */
  arrow?: 'up' | 'down'
  children: React.ReactNode
  zIndex?: number
  label?: string
}) {
  const [mounted, setMounted] = useState(open)
  const shown = useRef({ children, style, origin, arrow })
  if (open) shown.current = { children, style, origin, arrow }
  if (open && !mounted) setMounted(true)
  useEffect(() => {
    if (open || !mounted) return
    const t = setTimeout(() => setMounted(false), 160)
    return () => clearTimeout(t)
  }, [open, mounted])
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!mounted || typeof document === 'undefined') return null
  const c = shown.current
  return createPortal(
    <>
      {open && <div style={{ position: 'fixed', inset: 0, zIndex }} onClick={onClose} />}
      <div role="dialog" aria-label={label} className={`a-pop${open ? '' : ' is-out'}${c.arrow ? ` has-${c.arrow}` : ''}`}
        style={{ position: 'fixed', zIndex: zIndex + 1, transformOrigin: c.origin, ...c.style }} onClick={e => e.stopPropagation()}>
        {c.children}
      </div>
    </>,
    document.body,
  )
}

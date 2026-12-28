'use client'

import { useEffect, useRef, useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import type { ToastKind } from '@/lib/toast'

/** lib/toast.ts の showToast() を受けて、画面の下に 3 秒だけ出す。 */
export default function Toaster() {
  const [toast, setToast] = useState<{ message: string; kind: ToastKind; id: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ message: string; kind: ToastKind }>).detail
      setToast({ ...d, id: Date.now() })
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setToast(null), 3000)
    }
    window.addEventListener('rrpoker:toast', on)
    return () => { window.removeEventListener('rrpoker:toast', on); if (timer.current) clearTimeout(timer.current) }
  }, [])

  if (!toast) return null
  const Icon = toast.kind === 'ok' ? CircleCheck : CircleAlert
  return (
    <div role="status" aria-live="polite" key={toast.id} className="a-toast"
      style={{ position: 'fixed', left: '50%', bottom: 'calc(112px + env(safe-area-inset-bottom, 0px))', zIndex: 20000, pointerEvents: 'none' }}>
      <Icon size={18} strokeWidth={2} color={toast.kind === 'ok' ? '#1E7B34' : '#C62828'} aria-hidden style={{ flexShrink: 0 }} />
      <span>{toast.message}</span>
    </div>
  )
}

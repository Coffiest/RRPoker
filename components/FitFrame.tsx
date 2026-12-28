'use client'

/**
 * 1200×800 で組まれたタイマー画面を、置いた場所の幅にぴったり縮めて見せる。
 * 以前は 0.28 倍の決め打ちで、幅 320px のスマホでは右端(賞金)が切れ、広い画面では右が余っていた。
 * 幅は ResizeObserver で測る(毎コマではなく、大きさが変わったときだけ)。
 */
import { useEffect, useRef, useState } from 'react'
import WhenVisible from '@/components/WhenVisible'

export default function FitFrame({ src, title, w = 1200, h = 800 }: { src: string; title: string; w?: number; h?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => setScale(el.clientWidth / w)
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [w])
  return (
    <div ref={ref} style={{ position: 'relative', width: '100%', aspectRatio: `${w} / ${h}`, overflow: 'hidden' }}>
      {scale > 0 && (
        <WhenVisible>
          <iframe src={src} title={title} tabIndex={-1}
            style={{ position: 'absolute', top: 0, left: 0, width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', border: 'none', pointerEvents: 'none' }} />
        </WhenVisible>
      )}
    </div>
  )
}

'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Check } from 'lucide-react'

export interface TutorialStep {
  target: string
  title: string
  body: string
  spotlightPadding?: number
  spotlightRadius?: number
}

interface SpotlightRect {
  x: number
  y: number
  width: number
  height: number
  rx: number
}

interface TooltipPos {
  top?: number
  bottom?: number
}

interface Props {
  steps: TutorialStep[]
  onDone: () => void
  onSkip: () => void
}

export default function TutorialOverlay({ steps, onDone, onSkip }: Props) {
  const [currentStep, setCurrentStep] = useState(0)
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null)
  const [tooltipPos, setTooltipPos] = useState<TooltipPos | null>(null)
  const [show, setShow] = useState(false)

  useEffect(() => {
    let aborted = false
    setShow(false)
    setSpotlight(null)
    setTooltipPos(null)

    ;(async () => {
      const s = steps[currentStep]
      if (!s) return

      if (currentStep === 0) await new Promise(r => setTimeout(r, 300))
      if (aborted) return

      // 同じ印が 2 つある場合(PC のサイドバーと、隠れているスマホのフッター)は、見えているほうを指す。
      const el = (Array.from(document.querySelectorAll(`[data-tutorial="${s.target}"]`)) as HTMLElement[])
        .find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }) ?? null
      if (!el) {
        // No element found: show tooltip centered
        setTooltipPos({ top: Math.round(window.innerHeight * 0.38) })
        setShow(true)
        return
      }

      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      await new Promise(r => setTimeout(r, 400))
      if (aborted) return

      const rect = el.getBoundingClientRect()
      const padding = s.spotlightPadding ?? 12
      const radius = s.spotlightRadius ?? 18

      const sp: SpotlightRect = {
        x: Math.max(4, rect.left - padding),
        y: Math.max(4, rect.top - padding),
        width: rect.width + padding * 2,
        height: rect.height + padding * 2,
        rx: radius,
      }
      setSpotlight(sp)

      const centerY = rect.top + rect.height / 2
      const above = centerY > window.innerHeight * 0.55
      if (above) {
        setTooltipPos({ bottom: window.innerHeight - sp.y + 14 })
      } else {
        setTooltipPos({ top: sp.y + sp.height + 14 })
      }
      setShow(true)
    })()

    return () => { aborted = true }
  }, [currentStep, steps])

  const step = steps[currentStep]
  const isLast = currentStep >= steps.length - 1

  const advance = () => {
    if (isLast) onDone()
    else setCurrentStep(prev => prev + 1)
  }

  if (!step) return null

  return createPortal(
    <>
      <style>{`
        @keyframes tut-fade {
          from { opacity: 0; transform: translateX(-50%) translateY(8px); }
          to   { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
      `}</style>
      <div style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>

        {/* Dimmed overlay with spotlight cutout */}
        <svg
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 1 }}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <mask id="tut-mask">
              <rect x="0" y="0" width="100%" height="100%" fill="white" />
              {spotlight && (
                <rect
                  x={spotlight.x} y={spotlight.y}
                  width={spotlight.width} height={spotlight.height}
                  rx={spotlight.rx} fill="black"
                />
              )}
            </mask>
          </defs>
          <rect x="0" y="0" width="100%" height="100%" fill="rgba(0,0,0,0.62)" mask="url(#tut-mask)" />
        </svg>

        {/* Gold spotlight border */}
        {spotlight && show && (
          <div style={{
            position: 'absolute',
            left: spotlight.x, top: spotlight.y,
            width: spotlight.width, height: spotlight.height,
            borderRadius: spotlight.rx,
            border: '2px solid rgba(242, 169, 0,0.75)',
            boxShadow: '0 0 0 4px rgba(242, 169, 0,0.20)',
            pointerEvents: 'none',
            zIndex: 2,
          }} />
        )}

        {/* Tap background to advance */}
        <div style={{ position: 'absolute', inset: 0, zIndex: 3 }} onClick={advance} />

        {/* Tooltip card */}
        {show && (
          <div
            onClick={e => e.stopPropagation()}
            role="dialog" aria-label={step.title}
            className="a-dialog"
            style={{
              position: 'absolute',
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'calc(100% - 32px)',
              maxWidth: 360,
              padding: '20px 12px 12px 20px',
              zIndex: 4,
              animation: 'tut-fade 0.28s cubic-bezier(0.22,1,0.36,1) both',
              ...(tooltipPos ?? {}),
            }}
          >
            {/* 現在位置は数値と棒の両方で示す */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, paddingRight: 8 }}>
              <div aria-hidden style={{ flex: 1, display: 'flex', gap: 4 }}>
                {steps.map((_, i) => (
                  <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= currentStep ? '#F2A900' : 'rgba(120, 106, 48, 0.2)' }} />
                ))}
              </div>
              <span className="tech-num" style={{ fontSize: 12, color: 'var(--label3)' }}>{currentStep + 1} / {steps.length}</span>
            </div>

            <p style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.01em', color: 'var(--label)', marginBottom: 6, lineHeight: 1.35 }}>{step.title}</p>
            <p style={{ fontSize: 15, color: 'var(--label2)', lineHeight: 1.6, marginBottom: 16, paddingRight: 8 }}>{step.body}</p>

            {/* Buttons */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <button type="button" onClick={onSkip} className="a-txt" style={{ marginLeft: -12, color: 'var(--label3)' }}>スキップ</button>
              <button type="button" onClick={advance} className="a-cap is-main" style={{ minHeight: 46, padding: '0 22px' }}>
                {isLast ? <>はじめる<Check size={17} strokeWidth={2.4} aria-hidden /></> : <>次へ<ArrowRight size={17} strokeWidth={2.4} aria-hidden /></>}
              </button>
            </div>
          </div>
        )}
      </div>
    </>,
    document.body
  )
}

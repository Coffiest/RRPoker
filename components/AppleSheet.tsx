'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { hapticTap } from '@/lib/haptics'
import { createPortal } from 'react-dom'
import { Check, ChevronLeft, X } from 'lucide-react'
import { pushOverlay } from '@/lib/overlayStack'
import Loader from '@/components/Loader'

/**
 * 下から出る面。指で掴んで下げられ、投げれば飛び、途中で掴み返せる。
 *
 * ここだけは CSS のトランジションで書けない。トランジションは「今どこにいるか」
 * ではなく「どこから始めるか」を決め打ちするため、動いている最中に掴むと必ず
 * 跳ねる。指の速度を受け取ることもできない。so、位置はスプリングを毎フレーム
 * 積分して自分で持ち、DOM へ直接書く。React の state に入れると 60fps で
 * 再描画が走るので入れない。
 *
 * 実装している約束(.claude/skills/apple-design/SKILL.md):
 *  - 掴んだ位置からのずれを保つ(面の中央へ吸い付かせない)
 *  - 上端より上へは引けない。引くほど付いてこなくなる(ラバーバンド)
 *  - 離した瞬間の速度で、止まる位置を先に計算してから行き先を決める
 *  - 行き先へ向かうスプリングに、その速度をそのまま渡す(継ぎ目を作らない)
 *  - 動いている最中に掴んでも、今の位置と今の速度から続ける
 */

/** 慣性の投射。指を離した速度から、止まる位置を先に求める。 */
function project(velocity: number, decelerationRate = 0.998) {
  return (velocity / 1000) * decelerationRate / (1 - decelerationRate)
}

/** 境界の外側。引くほど付いてこなくする。 */
function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot))
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * シートの見出し。左に閉じる(×)、中央に題名、右に確定か操作を 1 つ。
 * 以前は画面ごとに ×が左・右・無しとばらばらだった。必ずこれを使う(2026-12-28)。
 */
export function SheetNav({ title, subtitle, right, confirm, onClose, onBack }: {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  right?: React.ReactNode
  confirm?: Props['confirm']
  onClose: () => void
  onBack?: () => void
}) {
  return (
    <div className="a-sheet-nav">
      {onBack
        ? <button type="button" className="a-round" onClick={onBack} aria-label="戻る"><span><ChevronLeft size={18} strokeWidth={2.2} aria-hidden /></span></button>
        : <button type="button" className="a-round" onClick={onClose} aria-label="閉じる"><span><X size={18} strokeWidth={2.2} aria-hidden /></span></button>}
      <div className="a-sheet-ttl">
        {typeof title === 'string' ? <h2>{title}</h2> : title}
        {subtitle != null && <p>{subtitle}</p>}
      </div>
      <div className="a-sheet-right">
        {confirm ? (
          <button type="button" className="a-round is-ok" onClick={confirm.onClick} disabled={confirm.disabled || confirm.busy} aria-label={confirm.label ?? '確定'}>
            <span>{confirm.busy ? <Loader size={16} light /> : <Check size={19} strokeWidth={2.6} aria-hidden />}</span>
          </button>
        ) : onBack && !right ? (
          <button type="button" className="a-round" onClick={onClose} aria-label="閉じる"><span><X size={18} strokeWidth={2.2} aria-hidden /></span></button>
        ) : right}
      </div>
    </div>
  )
}

type Props = {
  open: boolean
  /** 閉じきったときに 1 度呼ばれる。why は閉じ方(× / 外側・引き下げ・Esc)。 */
  onClose: (why: 'button' | 'away') => void
  children: React.ReactNode
  /** シート上部に固定で出す見出し。スクロールしても動かない。 */
  title?: React.ReactNode
  /** 下端に固定で出す操作。本文の長さに関係なく常に押せる。 */
  footer?: React.ReactNode
  /** 画面の高さに対する上限。既定は 88%。 */
  maxHeightVh?: number
  /** 面の最大幅。既定は 420px。 */
  maxWidth?: number
  /** 重なり順。呼び出し側で必要なら上げる。 */
  zIndex?: number
  /**
   * 中身をそのまま入れる(見出し・本文の枠を付けない)。見出しと、自分でスクロールする本文を
   * すでに持っている画面を、作りを変えずにこの面へ載せ替えるときに使う。
   */
  bare?: boolean
  /** 面の背景。既定は --sheet-bg(淡いアイボリー)。中身は白い組(.f-group)に入れる。 */
  background?: string
  /** 題名の下の小さな一行(店名・大会名など) */
  subtitle?: React.ReactNode
  /** 見出しの右。確定(緑の ✓)か、その場の操作を 1 つだけ。 */
  right?: React.ReactNode
  /** シートの中の 2 枚目にいるとき。左が「戻る」になり、× は右へ移る。 */
  onBack?: () => void
  /** 緑の ✓。押すと呼ばれる。閉じるかどうかは呼ばれた側が決める。 */
  confirm?: { onClick: () => void; label?: string; disabled?: boolean; busy?: boolean }
  /** 見出しのすぐ下に固定で出すもの(切り替え・検索など)。スクロールしても動かない。 */
  pinned?: React.ReactNode
  /** 保存中など、閉じてはいけないとき。掴んでも元の位置へ戻る。 */
  locked?: boolean
  /** 読み上げの名前。title が文字でないときに渡す。 */
  label?: string
}

export default function AppleSheet({
  open,
  onClose,
  children: childrenNow,
  title: titleNow,
  subtitle: subtitleNow,
  right: rightNow,
  confirm: confirmNow,
  pinned: pinnedNow,
  footer: footerNow,
  maxHeightVh = 88,
  maxWidth = 440,
  zIndex = 100,
  bare = false,
  background,
  locked = false,
  label,
  onBack,
}: Props) {
  // 閉じる動きの間は、開いていたときの中身をそのまま見せる(元のデータが先に消えても、面が空にならない)。
  const shown = useRef({ children: childrenNow, title: titleNow, subtitle: subtitleNow, right: rightNow, confirm: confirmNow, pinned: pinnedNow, footer: footerNow })
  if (open) shown.current = { children: childrenNow, title: titleNow, subtitle: subtitleNow, right: rightNow, confirm: confirmNow, pinned: pinnedNow, footer: footerNow }
  const { children, title, subtitle, right, confirm, pinned, footer } = shown.current
  const lockedRef = useRef(locked)
  lockedRef.current = locked

  const sheetRef = useRef<HTMLDivElement | null>(null)
  const scrimRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)

  // 面が閉じきるまで DOM に残す。閉じる動きの途中で消してしまわないため。
  const [mounted, setMounted] = useState(open)

  // 位置と速度。描画のたびに読み書きするので ref に置く。
  const y = useRef(0)
  const v = useRef(0)
  const raf = useRef<number | null>(null)
  const height = useRef(0)

  // ドラッグ中の状態。
  const dragging = useRef(false)
  const grabOffset = useRef(0)
  /** 直近数点の (時刻, 位置)。離す瞬間の速度をここから出す。 */
  const history = useRef<{ t: number; y: number }[]>([])

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const openRef = useRef(open)
  openRef.current = open

  /** 位置を DOM に書く。スクリムの濃さも位置に連れて薄くする。 */
  const paint = useCallback(() => {
    const el = sheetRef.current
    if (!el) return
    el.style.transform = `translate3d(0, ${y.current}px, 0)`
    const s = scrimRef.current
    if (s && height.current > 0) {
      const p = Math.min(1, Math.max(0, y.current / height.current))
      s.style.opacity = String(1 - p)
    }
  }, [])

  const stop = useCallback(() => {
    if (raf.current != null) cancelAnimationFrame(raf.current)
    raf.current = null
  }, [])

  /**
   * 今いる場所・今の速度から目標へ向かうスプリング。
   * 動いている最中に呼び直しても、位置と速度は引き継がれる。
   */
  const springTo = useCallback(
    (target: number, opts?: { velocity?: number; onRest?: () => void; bounce?: boolean }) => {
      stop()
      if (opts?.velocity != null) v.current = opts.velocity

      if (prefersReducedMotion()) {
        y.current = target
        v.current = 0
        paint()
        opts?.onRest?.()
        return
      }

      // damping 1.0 / response 0.4 を既定にする。掴んで投げた時だけ少し跳ねさせる。
      const response = opts?.bounce ? 0.34 : 0.4
      const zeta = opts?.bounce ? 0.82 : 1.0
      const omega = (2 * Math.PI) / response

      let last = performance.now()
      const step = (now: number) => {
        // タブが戻ってきた直後に大きく飛ばないよう、1フレーム分に丸める。
        const dt = Math.min((now - last) / 1000, 1 / 30)
        last = now

        const x = y.current - target
        const a = -omega * omega * x - 2 * zeta * omega * v.current
        v.current += a * dt
        y.current += v.current * dt

        // 目標に十分近く、かつ十分遅くなったら止める。
        if (Math.abs(y.current - target) < 0.4 && Math.abs(v.current) < 12) {
          y.current = target
          v.current = 0
          paint()
          raf.current = null
          opts?.onRest?.()
          return
        }
        paint()
        raf.current = requestAnimationFrame(step)
      }
      raf.current = requestAnimationFrame(step)
    },
    [paint, stop],
  )

  const dismiss = useCallback(
    (velocity = 0, why: 'button' | 'away' = 'away') => {
      // 利用者が閉じようとしたが、閉じてはいけない間は元の位置へ戻す。
      if (openRef.current && lockedRef.current) { springTo(0, { velocity }); return }
      const h = height.current || window.innerHeight
      springTo(h, {
        velocity,
        onRest: () => {
          // 閉じきったら DOM から外す(残すと透明な幕が画面を覆い、何も押せなくなる)。
          setMounted(false)
          if (openRef.current) onCloseRef.current(why)
        },
      })
    },
    [springTo],
  )

  // 開閉。開いたら下から立ち上げ、閉じたら下へ送る。
  useEffect(() => {
    if (open) setMounted(true)
    else if (mounted) dismiss(0)
  }, [open, mounted, dismiss])

  useLayoutEffect(() => {
    if (!mounted || !open) return
    const el = sheetRef.current
    if (!el) return
    // PC では中央に出すので、画面の外まで送る距離が長くなる。
    height.current = document.documentElement.classList.contains('pc') ? (window.innerHeight + el.offsetHeight) / 2 : el.offsetHeight
    y.current = height.current
    v.current = 0
    paint()
    // 一拍おいてから立ち上げる。初期位置が確実に描かれてから動かすため。
    const id = requestAnimationFrame(() => springTo(0, { velocity: 0 }))
    return () => cancelAnimationFrame(id)
  }, [mounted, open, paint, springTo])

  useEffect(() => stop, [stop])

  // 背後のスクロールを止め、Esc は一番上の面だけが受け取る(lib/overlayStack.ts)。
  useEffect(() => {
    if (!mounted) return
    const o = pushOverlay()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && o.isTop()) dismiss(0) }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); o.release() }
  }, [mounted, dismiss])

  /* ---- ジェスチャー -------------------------------------------------- */

  /** 指を置いた位置。10px 動くまでは「押しただけ」として扱う(ボタンや入力欄を押せるように)。 */
  const pending = useRef<{ x: number; y: number; id: number } | null>(null)

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    // 入力欄の中は文字の選択・カーソル移動に使うので、面は掴まない。
    if ((e.target as HTMLElement).closest?.('input, textarea, select, [data-no-drag]')) return
    // 本文を上に送っている途中は、面ではなく本文を動かす(指の下にある、スクロールできる箱を見る)。
    for (let n = e.target as HTMLElement | null; n && n !== sheetRef.current; n = n.parentElement) {
      if (n.scrollTop > 0) return
    }
    pending.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
  }

  const beginDrag = (e: React.PointerEvent) => {
    // 動いている最中でも掴める。今の位置をそのまま引き継ぐ。
    stop()
    dragging.current = true
    grabOffset.current = e.clientY - y.current   // 掴んだ場所からのずれを保つ
    history.current = [{ t: performance.now(), y: y.current }]
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const p = pending.current
    if (!dragging.current && p && p.id === e.pointerId) {
      const dy = e.clientY - p.y
      const dx = e.clientX - p.x
      // 下向きに 10px 動いて初めて面を掴む。横や上なら本文のスクロールに任せる。
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { pending.current = null; return }
      if (dy < -10) { pending.current = null; return }
      if (dy > 10) { pending.current = null; beginDrag(e) }
    }
    if (!dragging.current) return
    let next = e.clientY - grabOffset.current

    // 上端より上へは引けない。引くほど付いてこなくする。
    if (next < 0) next = -rubberband(-next, height.current || window.innerHeight)

    y.current = next
    paint()

    const t = performance.now()
    history.current.push({ t, y: next })
    // 直近 100ms だけ残す。古い点を混ぜると速度がなまる。
    while (history.current.length > 2 && t - history.current[0].t > 100) history.current.shift()
  }

  const endDrag = (e: React.PointerEvent) => {
    pending.current = null
    if (!dragging.current) return
    dragging.current = false
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId) } catch {}

    // 離した瞬間の速度(px/s)。
    const h = history.current
    const first = h[0]
    const last = h[h.length - 1]
    const dt = last && first ? (last.t - first.t) / 1000 : 0
    const velocity = dt > 0 ? (last.y - first.y) / dt : 0

    // 止まる位置を先に求めてから、行き先を決める。
    const projected = y.current + project(velocity)
    const sheetH = height.current || window.innerHeight

    if (projected > sheetH * 0.42) { hapticTap(); dismiss(velocity) }
    else springTo(0, { velocity, bounce: Math.abs(velocity) > 320 })
  }

  if (!mounted) return null

  // 親の重なり順(z-index)に閉じ込められないよう、body の直下に出す。
  return createPortal(
    // 押した合図を、React の親(下にあるシートや行)へ伝えない。
    <div style={{ position: 'fixed', inset: 0, zIndex }} onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
      <div
        ref={scrimRef}
        className="a-scrim"
        onClick={() => dismiss(0)}
        style={{ position: 'absolute', inset: 0 }}
      />
      <div
        className="a-sheet-wrap"
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <div
          ref={sheetRef}
          className="a-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={label ?? (typeof title === 'string' ? title : undefined)}
          style={{
            pointerEvents: 'auto',
            width: '100%',
            maxWidth,
            maxHeight: `${maxHeightVh}dvh`,
            display: 'flex',
            flexDirection: 'column',
            willChange: 'transform',
            touchAction: 'none',
            animation: 'none',   // 位置はスプリングが持つ
            ...(background ? { background } : {}),
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div className="a-grabber" />
          {bare ? children : <>
          <SheetNav title={title} subtitle={subtitle} right={right} confirm={confirm} onBack={onBack} onClose={() => dismiss(0, 'button')} />
          {pinned != null && <div className="a-sheet-pinned">{pinned}</div>}
          <div ref={bodyRef} className={`a-sheet-body${footer == null ? ' is-last' : ''}`}>
            {children}
          </div>
          {footer != null && <div className="a-sheet-foot">{footer}</div>}
          </>}
        </div>
      </div>
    </div>,
    document.body,
  )
}

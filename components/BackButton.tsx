'use client'

/**
 * 戻るボタン。左上に置く丸いボタン(見た目 36px、押せる範囲 44px。2026-12-28 に黒い輪からこの形へ)。
 * onClick も href も無ければ前の画面へ戻る。light は濃い面の上。
 */
import { useRouter } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'

export default function BackButton({ onClick, href, label = '戻る', light = false, className = '', style }: {
  onClick?: () => void
  /** 押すとこの画面へ移る(サーバーで作る画面から使うとき) */
  href?: string
  label?: string
  light?: boolean
  className?: string
  style?: React.CSSProperties
}) {
  const router = useRouter()
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick ?? (() => (href ? router.push(href) : router.back()))}
      className={`a-round${light ? ' is-light' : ''}${className ? ` ${className}` : ''}`} style={style}>
      <span><ChevronLeft strokeWidth={2.4} style={{ marginLeft: -2, width: 21, height: 21 }} aria-hidden /></span>
    </button>
  )
}

/**
 * 同じ丸で、矢印以外のアイコンを出す。閉じる(×)・編集など丸いアイコンのボタンはすべてこれ。
 */
export function RingButton({ icon, onClick, label, light = false, className = '', style, disabled }: {
  icon: React.ReactNode
  onClick: () => void
  label: string
  light?: boolean
  className?: string
  style?: React.CSSProperties
  disabled?: boolean
}) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={`a-round${light ? ' is-light' : ''}${className ? ` ${className}` : ''}`} style={style}>
      <span aria-hidden>{icon}</span>
    </button>
  )
}

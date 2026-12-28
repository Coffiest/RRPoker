'use client'

import BackButton from '@/components/BackButton'

/**
 * 下の階層の画面の見出し(2026-12-28)。左に戻る、その右に題名。
 * 以前は戻るが画面の下や中央にあり、画面ごとに場所が違っていた。
 */
export default function PageHead({ title, className = '', right, onBack }: {
  title: string
  /** 題名に付けるコンソール風の飾り(term-prompt-arrow など) */
  className?: string
  right?: React.ReactNode
  onBack?: () => void
}) {
  return (
    <div className="k-head">
      <BackButton onClick={onBack} />
      <h1 className={`font-display min-w-0 flex-1 ${className}`}>{title}</h1>
      {right}
    </div>
  )
}

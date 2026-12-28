'use client'

import AppleDialog from '@/components/AppleDialog'

/**
 * iOS のアラートに合わせた確認ダイアログ。取り消せない操作(削除・お金の確定など)の前だけに使う。
 * 何にでも出すと、読まずに押す癖がつく(.claude/skills/apple-design §16 Agency)。
 */
export type ConfirmRequest = {
  title: string
  message: string
  /** 実行ボタンの文言。「削除」「承認」など、動詞で具体的に。 */
  action: string
  /** 取り消せない・失うものがある操作なら赤にする。 */
  destructive?: boolean
  run: () => Promise<void> | void
}

export default function ConfirmDialog({ request, onClose, zIndex = 2000 }: { request: ConfirmRequest | null; onClose: () => void; /** 下から出る画面の上に重ねるときは大きくする */ zIndex?: number }) {
  return (
    <AppleDialog open={!!request} onClose={onClose} zIndex={zIndex} title={request?.title ?? ''} message={request?.message}
      actions={[
        { label: 'キャンセル', onClick: onClose },
        { label: request?.action ?? '', kind: request?.destructive ? 'danger' : 'main', onClick: async () => { const run = request?.run; onClose(); await run?.() } },
      ]} />
  )
}

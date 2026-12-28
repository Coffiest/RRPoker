'use client'

/**
 * プレイヤーのホーム「入店中」のカードの中に出す「プレイヤーズガイドはこちら」(lib/playerGuide.ts)。
 * 店舗が ON にしてファイルを入れているときだけ出す。サムネイルを押すとアプリの中で開き、保存もできる。
 */

import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { BookOpen, Download, ExternalLink } from 'lucide-react'
import { db } from '@/lib/firebase'
import AppleSheet from '@/components/AppleSheet'
import { GuideThumb } from '@/components/PlayerGuideSettings'
import { type GuideFile, guideDownloadHref, guideFilesOf, isPdf } from '@/lib/playerGuide'

export default function PlayerGuideStrip({ storeId }: { storeId: string }) {
  const [files, setFiles] = useState<GuideFile[]>([])
  const [open, setOpen] = useState<GuideFile | null>(null)

  useEffect(() => {
    if (!storeId) return
    return onSnapshot(doc(db, 'stores', storeId), snap => {
      const d = snap.data()
      setFiles(d?.playerGuideEnabled === true ? guideFilesOf(d?.playerGuideFiles) : [])
    }, () => setFiles([]))
  }, [storeId])

  if (files.length === 0) return null
  return (
    <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--sep)', display: 'flex', alignItems: 'center', gap: 16 }}>
      <p style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontSize: 12, fontWeight: 700, color: 'var(--label)' }}>
        <BookOpen size={14} strokeWidth={2} color="var(--accent-ink)" aria-hidden style={{ flexShrink: 0 }} />
        プレイヤーズガイドはこちら
      </p>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        {files.map(f => (
          <button key={f.id} type="button" onClick={() => setOpen(f)} aria-label={`${f.name}を開く`}
            style={{ minWidth: 44, minHeight: 44, padding: 0, border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <GuideThumb f={f} size={44} />
          </button>
        ))}
      </div>

      <AppleSheet open={!!open} onClose={() => setOpen(null)} maxWidth={720} maxHeightVh={94}
        title="PLAYER'S GUIDE" subtitle={open?.name}
        footer={open && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <a href={open.url} target="_blank" rel="noopener noreferrer" className="a-cap">
              <ExternalLink size={16} strokeWidth={2} aria-hidden /> 全画面で開く
            </a>
            <a href={guideDownloadHref(open)} download={open.name} className="a-cap is-main">
              <Download size={16} strokeWidth={2} aria-hidden /> 保存
            </a>
          </div>
        )}>
        {open && (
          <div>
            {isPdf(open)
              ? <iframe src={open.url} title={open.name} style={{ width: '100%', height: '62dvh', border: 'none', borderRadius: 16, background: '#F6F1DE' }} />
              // eslint-disable-next-line @next/next/no-img-element -- Storage の画像
              : <img src={open.url} alt={open.name} style={{ width: '100%', height: 'auto', borderRadius: 16, display: 'block' }} />}
          </div>
        )}
      </AppleSheet>
    </div>
  )
}

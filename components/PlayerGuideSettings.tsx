'use client'

/**
 * 店舗の設定「プレイヤーズガイド」(lib/playerGuide.ts)。
 * ON/OFF と、ファイル(PDF・画像、最大 5 つ・1 つ 20MB まで)の追加・削除。
 * 追加は「ファイルを選ぶ」か、枠へのドラッグ&ドロップ。
 */

import { useEffect, useRef, useState } from 'react'
import { doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref as sref, uploadBytesResumable } from 'firebase/storage'
import { FileText, Trash2, Upload } from 'lucide-react'
import { db, storage } from '@/lib/firebase'
import { showToast } from '@/lib/toast'
import {
  GUIDE_ACCEPT, GUIDE_MAX_BYTES, GUIDE_MAX_FILES, type GuideFile,
  formatBytes, guideFilesOf, isGuideType, isPdf,
} from '@/lib/playerGuide'

export function GuideThumb({ f, size = 48 }: { f: GuideFile; size?: number }) {
  return (
    <span style={{ width: size, height: size, borderRadius: 10, overflow: 'hidden', flexShrink: 0, background: 'var(--well)', boxShadow: 'inset 0 0 0 1px rgba(58,50,16,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 4 }}>
      {isPdf(f)
        ? <>
            <FileText size={Math.round(size * 0.42)} strokeWidth={2} color="#C62828" aria-hidden />
            <span className="tech-label" style={{ fontSize: 9, color: '#C62828', lineHeight: 1 }}>PDF</span>
          </>
        // eslint-disable-next-line @next/next/no-img-element -- Storage の画像
        : <img src={f.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
    </span>
  )
}

export default function PlayerGuideSettings({ storeId }: { storeId: string }) {
  const [enabled, setEnabled] = useState(false)
  const [files, setFiles] = useState<GuideFile[]>([])
  const [progress, setProgress] = useState<{ name: string; pct: number } | null>(null)
  const [over, setOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const filesRef = useRef<GuideFile[]>([])
  useEffect(() => { filesRef.current = files }, [files])

  useEffect(() => {
    if (!storeId) return
    return onSnapshot(doc(db, 'stores', storeId), snap => {
      const d = snap.data()
      setEnabled(d?.playerGuideEnabled === true)
      setFiles(guideFilesOf(d?.playerGuideFiles))
    }, () => {})
  }, [storeId])

  const toggle = async () => {
    const next = !enabled
    setEnabled(next)
    try { await updateDoc(doc(db, 'stores', storeId), { playerGuideEnabled: next }) }
    catch { setEnabled(!next); showToast('保存できませんでした') }
  }

  const addFiles = async (list: File[]) => {
    for (const file of list) {
      if (filesRef.current.length >= GUIDE_MAX_FILES) { showToast(`ファイルは ${GUIDE_MAX_FILES} つまでです`); break }
      if (!isGuideType(file.type)) { showToast(`${file.name}: PDF か画像を選んでください`); continue }
      if (file.size > GUIDE_MAX_BYTES) { showToast(`${file.name}: 20MB までです`); continue }
      const ext = (file.name.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? '').toLowerCase()
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      const path = `stores/${storeId}/guides/${id}${ext}`
      setProgress({ name: file.name, pct: 0 })
      try {
        const task = uploadBytesResumable(sref(storage, path), file, { contentType: file.type })
        // 置き場所(Storage)が使えないと、部品が送り直しを続けて 0% のまま止まって見える。
        // 20 秒たっても 1 バイトも送れなければ止めて、理由を出す
        let moved = false
        const stall = setTimeout(() => { if (!moved) task.cancel() }, 20_000)
        try {
          await new Promise<void>((resolve, reject) => {
            task.on('state_changed', s => {
              if (s.bytesTransferred > 0) moved = true
              setProgress({ name: file.name, pct: s.totalBytes ? Math.round((s.bytesTransferred / s.totalBytes) * 100) : 0 })
            }, reject, () => resolve())
          })
        } catch (e) {
          const code = (e as { code?: string })?.code ?? ''
          throw new Error(
            code === 'storage/canceled' && !moved ? 'ファイルの置き場所(Firebase Storage)につながりません。Storage が有効になっているか確認してください'
            : code === 'storage/unauthorized' ? '保存する権限がありません(Storage のルールが入っていない可能性があります)'
            : `保存できませんでした(${code || '不明なエラー'})`)
        } finally { clearTimeout(stall) }
        const url = await getDownloadURL(task.snapshot.ref)
        const next = [...filesRef.current, { id, name: file.name, url, path, contentType: file.type, size: file.size }]
        filesRef.current = next
        setFiles(next)
        await updateDoc(doc(db, 'stores', storeId), { playerGuideFiles: next })
      } catch (e) {
        showToast(`${file.name}: ${e instanceof Error ? e.message : '保存できませんでした'}`)
        break
      }
    }
    setProgress(null)
  }

  const remove = async (f: GuideFile) => {
    const next = filesRef.current.filter(x => x.id !== f.id)
    try {
      await updateDoc(doc(db, 'stores', storeId), { playerGuideFiles: next })
      setFiles(next)
      deleteObject(sref(storage, f.path)).catch(() => {})
    } catch { showToast('削除できませんでした') }
  }

  const full = files.length >= GUIDE_MAX_FILES
  return (
    <>
      <div className="f-row">
        <span className="f-l">プレイヤーズガイドを出す</span>
        <button type="button" role="switch" aria-checked={enabled} onClick={() => void toggle()} className="a-switch" aria-label="プレイヤーズガイドを出す" />
      </div>
      {files.map(f => (
        <div key={f.id} className="f-row" style={{ paddingRight: 4 }}>
          <a href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`${f.name}を開く`}><GuideThumb f={f} size={44} /></a>
          <span className="f-l" style={{ overflowWrap: 'anywhere' }}>{f.name}<small className="tech-num">{formatBytes(f.size)}</small></span>
          <button type="button" className="a-txt" onClick={() => void remove(f)} aria-label={`${f.name}を削除`} style={{ width: 44 }}>
            <Trash2 size={18} strokeWidth={2} color="#C62828" aria-hidden style={{ margin: '0 auto' }} />
          </button>
        </div>
      ))}
      {!full && (
        <button type="button" className="f-row is-main" disabled={!!progress}
          onDragOver={e => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); void addFiles(Array.from(e.dataTransfer.files)) }}
          onClick={() => inputRef.current?.click()}
          style={over ? { background: 'rgba(242, 169, 0, 0.18)' } : undefined}>
          <Upload size={20} strokeWidth={2} aria-hidden style={{ flexShrink: 0 }} />
          {progress
            ? <span className="f-l tech-num" style={{ overflowWrap: 'anywhere' }}>アップロード中 {progress.pct}%<small>{progress.name}</small></span>
            : <span className="f-l">ファイルを追加<small style={{ fontWeight: 400 }}>PDF・画像 / 1 つ 20MB まで / あと {GUIDE_MAX_FILES - files.length} つ。ドラッグでも入れられます</small></span>}
        </button>
      )}
      <input ref={inputRef} type="file" accept={GUIDE_ACCEPT} multiple hidden
        onChange={e => { const l = Array.from(e.target.files ?? []); e.target.value = ''; if (l.length) void addFiles(l) }} />
    </>
  )
}

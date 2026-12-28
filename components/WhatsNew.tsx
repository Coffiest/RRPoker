'use client'

/**
 * 新機能のお知らせのポップアップ(オーナー指定・2026-12-23)。中身は lib/whatsNew.ts。
 * まだ見ていないものだけを 1 回だけ出す。閉じたら users/{uid}.whatsNewSeen と端末に印を残す。
 */
import { useEffect, useMemo, useState } from 'react'
import { arrayUnion, doc, updateDoc } from 'firebase/firestore'
import AppleSheet from '@/components/AppleSheet'
import { db } from '@/lib/firebase'
import { SEEN_KEY, unseenReleases, type Release } from '@/lib/whatsNew'

type Props = { uid: string; role?: string | null; seen?: string[] | null; createdAtMs?: number | null }

function localSeen(): string[] {
  try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [] } catch { return [] }
}

export default function WhatsNew({ uid, role, seen, createdAtMs }: Props) {
  const list: Release[] = useMemo(() => unseenReleases({ role, seen: [...(seen ?? []), ...localSeen()], createdAtMs }), [role, seen, createdAtMs])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    // 画面が落ち着いてから出す
    if (list.length > 0) { const id = setTimeout(() => setOpen(true), 600); return () => clearTimeout(id) }
  }, [uid, list])

  const close = () => {
    setOpen(false)
    const ids = list.map(r => r.id)
    if (ids.length === 0) return
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(new Set([...localSeen(), ...ids])))) } catch {}
    updateDoc(doc(db, 'users', uid), { whatsNewSeen: arrayUnion(...ids) }).catch(() => {})
  }

  if (list.length === 0) return null
  return (
    <AppleSheet open={open} onClose={close} maxWidth={480} zIndex={400}
      title="新しくなりました" subtitle={<span className="tech-label">{"// WHAT'S NEW"}</span>}
      footer={<button type="button" className="a-cap is-main" onClick={close}>OK</button>}
    >
      {list.map((r, n) => (
        <section key={r.id} style={{ marginTop: n ? 32 : 0 }}>
          <h3 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.35, color: 'var(--label)', margin: '0 4px' }}>{r.title}</h3>
          <p className="tech-num" style={{ fontSize: 12, color: 'var(--label3)', margin: '4px 4px 12px' }}>{r.date.replace(/-/g, '.')}</p>
          <div className="f-group">
            {r.items.map((it, i) => (
              <div key={i} style={{ padding: '14px 16px', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
                <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--label)', margin: 0 }}>{it.title}</p>
                <p style={{ fontSize: 14, color: 'var(--label2)', margin: '4px 0 0', lineHeight: 1.65 }}>{it.body}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </AppleSheet>
  )
}

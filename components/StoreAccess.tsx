'use client'

// 店舗の権限まわりの画面(lib/storeAccess.ts)。
// - GrantAccessSheet: プレイヤーが「権限を追加」。店舗のアカウントで一度ログインして本人確認する
// - ManageAccessSheet: 店舗オーナーが「権限を管理」。付いている人の一覧・外す・プレイヤーIDで付ける
// - StoreChooserSheet: 権限のある店舗が複数あるとき、どの店舗の画面を開くか選ぶ

import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { collection, doc, getDoc, getDocs, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import AppleSheet from '@/components/AppleSheet'
import ConfirmDialog, { type ConfirmRequest } from '@/components/ConfirmDialog'
import { addManager, grantByStoreLogin, removeManager, type ManagedStore } from '@/lib/storeAccess'

export function GrantAccessSheet({ open, onClose, uid }: { open: boolean; onClose: () => void; uid: string | null }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => { if (!open) { setPassword(''); setMsg(null) } }, [open])

  const submit = async () => {
    if (!uid || !email || !password) return
    setBusy(true); setMsg(null)
    try {
      const r = await grantByStoreLogin(email, password, uid)
      setMsg({ ok: true, text: `${r.name} の権限を追加しました` })
      setPassword('')
    } catch (e: any) {
      const m = String(e?.message ?? '')
      setMsg({
        ok: false,
        text: m === 'not_store' ? '店舗のアカウントではありません'
          : m === 'not_owner' ? 'この店舗のオーナーのアカウントでログインしてください'
          : m === 'self' ? '自分自身には追加できません'
          : 'ログインできませんでした。メールアドレスとパスワードを確かめてください',
      })
    } finally { setBusy(false) }
  }

  return (
    <AppleSheet open={open} onClose={onClose} zIndex={1300}
      title="権限を追加">
      <div className="f-group">
        <div className="f-row"><input className="f-l" style={{ textAlign: 'left' }} type="email" autoComplete="off" aria-label="店舗のメールアドレス" placeholder="店舗のメールアドレス" value={email} onChange={e => setEmail(e.target.value)} /></div>
        <div className="f-row"><input className="f-l" style={{ textAlign: 'left' }} type="password" autoComplete="off" aria-label="店舗のパスワード" placeholder="店舗のパスワード" value={password} onChange={e => setPassword(e.target.value)} /></div>
      </div>
      <p className="f-note">店舗のアカウントで一度だけログインすると、その店舗の画面をこのアカウントから使えるようになる。パスワードは保存しない。</p>
      <button type="button" className="a-cap is-main" style={{ width: '100%', marginTop: 24 }} disabled={busy || !email || !password} onClick={submit}>
        {busy ? '確認中…' : 'ログインして権限を追加'}
      </button>
      {msg && <Note msg={msg} />}
    </AppleSheet>
  )
}

type Member = { uid: string; name: string; playerId?: string }

export function ManageAccessSheet({ open, onClose, storeId }: { open: boolean; onClose: () => void; storeId: string | null }) {
  const [members, setMembers] = useState<Member[]>([])
  const [pid, setPid] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)

  useEffect(() => {
    if (!open || !storeId) return
    return onSnapshot(doc(db, 'stores', storeId), async snap => {
      const ids: string[] = Array.isArray(snap.data()?.managerUids) ? snap.data()!.managerUids : []
      const list = await Promise.all(ids.map(async id => {
        const u = (await getDoc(doc(db, 'users', id)).catch(() => null))?.data()
        return { uid: id, name: u?.name ?? '(名前なし)', playerId: u?.playerId }
      }))
      setMembers(list)
    }, () => {})
  }, [open, storeId])
  useEffect(() => { if (!open) { setMsg(null); setPid('') } }, [open])

  const add = async () => {
    if (!storeId || !pid.trim()) return
    setMsg(null)
    const snap = await getDocs(query(collection(db, 'users'), where('playerId', '==', pid.trim()))).catch(() => null)
    const hit = snap?.docs.find(d => d.data().role !== 'store')
    if (!hit) { setMsg({ ok: false, text: 'そのプレイヤーIDは見つかりません' }); return }
    try {
      await addManager(storeId, hit.id)
      setMsg({ ok: true, text: `${hit.data().name ?? 'プレイヤー'} に権限を付けました` }); setPid('')
    } catch { setMsg({ ok: false, text: '権限を付けられませんでした(オーナーのアカウントで操作してください)' }) }
  }

  return (
    <AppleSheet open={open} onClose={onClose} zIndex={1300}
      title="権限を管理">
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
      <div className="f-group">
        {members.length === 0 && <p className="f-empty">権限を付けた人はいない</p>}
        {members.map(m => (
          <div key={m.uid} className="f-row" style={{ paddingRight: 4 }}>
            <span className="f-l">{m.name}{m.playerId && <small className="tech-num">ID {m.playerId}</small>}</span>
            <button type="button" className="a-txt" style={{ color: '#C62828' }} onClick={() => setConfirm({
              title: '権限を外す', message: `${m.name} の権限を外しますか?`, action: '外す', destructive: true,
              run: async () => { if (storeId) await removeManager(storeId, m.uid) },
            })}>外す</button>
          </div>
        ))}
      </div>
      <p className="f-note">権限を付けたプレイヤーは、この店舗の画面をオーナーと同じように使える。権限の付け外し・店舗の削除・解約はオーナーだけ。</p>
      <p className="f-h">プレイヤーIDで権限を付ける</p>
      <div className="f-group">
        <div className="f-row" style={{ paddingRight: 4 }}>
          <input className="f-l" style={{ textAlign: 'left' }} aria-label="プレイヤーID" placeholder="プレイヤーID" value={pid} onChange={e => setPid(e.target.value)} />
          <button type="button" className="a-txt" onClick={add} disabled={!pid.trim()}>付ける</button>
        </div>
      </div>
      {msg && <Note msg={msg} />}
    </AppleSheet>
  )
}

export function StoreChooserSheet({ open, onClose, stores, onPick }: { open: boolean; onClose: () => void; stores: ManagedStore[]; onPick: (id: string) => void }) {
  return (
    <AppleSheet open={open} onClose={onClose} zIndex={1300}
      title="店舗の画面を開く">
      <div className="f-group">
        {stores.map(s => (
          <button key={s.id} type="button" className="f-row has-ico" onClick={() => onPick(s.id)}>
            <span style={{ width: 36, height: 36, borderRadius: '50%', overflow: 'hidden', background: 'var(--fill)', flexShrink: 0 }}>
              {s.iconUrl && <img src={s.iconUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </span>
            <span className="f-l">{s.name}</span>
            <ChevronRight size={17} className="f-chev" aria-hidden />
          </button>
        ))}
      </div>
    </AppleSheet>
  )
}

/** 追加・失敗の知らせ */
function Note({ msg }: { msg: { ok: boolean; text: string } }) {
  return <p role={msg.ok ? 'status' : 'alert'} style={{ marginTop: 16, textAlign: 'center', fontSize: 14, fontWeight: 600, color: msg.ok ? '#1E7B34' : '#C62828' }}>{msg.text}</p>
}

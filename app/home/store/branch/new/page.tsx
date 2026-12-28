'use client'

import { Camera, Store } from "lucide-react"
import PageHead from "@/components/PageHead"
import Loader from "@/components/Loader"
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { auth, db } from '@/lib/firebase'
import { arrayUnion, collection, doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { resizeImageToDataUrl } from '@/lib/image'

const generateCode = () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let result = ''
  for (let i = 0; i < 6; i += 1) result += chars[Math.floor(Math.random() * chars.length)]
  return result
}

export default function BranchStorePage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [name, setName] = useState('')
  const [postalCode, setPostalCode] = useState('')
  const [addressLine, setAddressLine] = useState('')
  const [addressDetail, setAddressDetail] = useState('')
  const [description, setDescription] = useState('')
  const [ringBlindSb, setRingBlindSb] = useState('')
  const [ringBlindBb, setRingBlindBb] = useState('')
  const [iconDataUrl, setIconDataUrl] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [parentStoreId, setParentStoreId] = useState<string | null>(null)
  const [missingFields, setMissingFields] = useState({ name: false, postalCode: false, addressLine: false, addressDetail: false })

  const MAX_ICON_SIZE = 5 * 1024 * 1024
  const MAX_ICON_EDGE = 200
  const ICON_QUALITY = 0.7
  const MAX_DATA_URL_LENGTH = 900000

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async user => {
      if (!user) { router.replace('/'); return }
      const userSnap = await getDoc(doc(db, 'users', user.uid))
      const sid = userSnap.data()?.storeId
      // 系列店の追加はオーナーだけ(権限を付けたプレイヤーは不可)
      if (!sid || userSnap.data()?.role !== 'store') { router.replace('/home/store'); return }
      setParentStoreId(sid)
      const storeSnap = await getDoc(doc(db, 'stores', sid))
      const data = storeSnap.data()
      if (!data) return
      setName(data.name ?? '')
      setPostalCode(data.postalCode ?? '')
      setAddressLine(data.addressLine ?? '')
      setAddressDetail(data.addressDetail ?? '')
      setDescription(data.description ?? '')
      if (typeof data.ringBlindSb === 'number') setRingBlindSb(String(data.ringBlindSb))
      if (typeof data.ringBlindBb === 'number') setRingBlindBb(String(data.ringBlindBb))
      if (data.iconUrl) { setIconDataUrl(data.iconUrl); setPreviewUrl(data.iconUrl) }
    })
    return () => unsub()
  }, [router])

  useEffect(() => {
    return () => { if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl) }
  }, [previewUrl])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_ICON_SIZE) { setError('画像サイズが大きすぎます（5MBまで）'); return }
    if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl)
    void (async () => {
      try {
        const dataUrl = await resizeImageToDataUrl(file, MAX_ICON_EDGE, ICON_QUALITY)
        if (dataUrl.length > MAX_DATA_URL_LENGTH) { setError('画像サイズが大きすぎます'); return }
        setIconDataUrl(dataUrl); setPreviewUrl(dataUrl)
      } catch (e: any) { setError(e.message || '画像の登録に失敗しました') }
    })()
  }

  const validate = () => {
    const m = { name: !name.trim(), postalCode: !postalCode.trim(), addressLine: !addressLine.trim(), addressDetail: !addressDetail.trim() }
    setMissingFields(m)
    if (m.name || m.postalCode || m.addressLine || m.addressDetail) { setError('必須項目が入力されていません'); return false }
    const sb = ringBlindSb.trim(), bb = ringBlindBb.trim()
    if ((sb && !bb) || (!sb && bb)) { setError('ブラインドのSB/BBは両方入力してください'); return false }
    if (sb && bb) {
      const sv = Number(sb), bv = Number(bb)
      if (!Number.isInteger(sv) || !Number.isInteger(bv) || sv < 0 || bv < 0) { setError('ブラインドは0以上の整数で入力してください'); return false }
    }
    setError(''); return true
  }

  const saveProfile = async () => {
    const user = auth.currentUser
    if (!user || !parentStoreId) return
    if (!validate()) return
    setLoading(true)
    try {
      // Determine the shared balance group ID
      const parentSnap = await getDoc(doc(db, 'stores', parentStoreId))
      const parentData = parentSnap.data()
      const balanceGroupId = parentData?.balanceGroupId ?? parentStoreId
      if (!parentData?.balanceGroupId) {
        await updateDoc(doc(db, 'stores', parentStoreId), { balanceGroupId })
      }

      // Generate a unique store code
      let code = generateCode()
      while ((await getDoc(doc(collection(db, 'stores'), code))).exists()) code = generateCode()

      const iconUrl = iconDataUrl ?? undefined
      const fullAddress = `${postalCode.trim()} ${addressLine.trim()} ${addressDetail.trim()}`
      const sb = ringBlindSb.trim(), bb = ringBlindBb.trim()
      const blindPayload = sb && bb ? { ringBlindSb: Number(sb), ringBlindBb: Number(bb) } : {}

      // Inherit the parent store's subscription so affiliate stores share the
      // same billing state and contract end date. Stored as a nested object to
      // match the webhook's update() writes (setDoc does not expand dot keys).
      const parentSub = parentData?.subscription
      const subscriptionPayload = parentSub?.stripeSubscriptionId ? { subscription: parentSub } : {}

      await setDoc(doc(db, 'stores', code), {
        name: name.trim(),
        postalCode: postalCode.trim(),
        addressLine: addressLine.trim(),
        addressDetail: addressDetail.trim(),
        description: description.trim(),
        address: fullAddress,
        ...(iconUrl ? { iconUrl } : {}),
        ...blindPayload,
        ...subscriptionPayload,
        code,
        ownerUid: user.uid,
        // 本店で権限を付けた人は系列店も操作できる(lib/storeAccess.ts)
        ...(Array.isArray(parentData?.managerUids) && parentData.managerUids.length ? { managerUids: parentData.managerUids } : {}),
        balanceGroupId,
        createdAt: serverTimestamp(),
      }, { merge: true })

      await updateDoc(doc(db, 'users', user.uid), {
        ownedStoreIds: arrayUnion(parentStoreId, code),
      })

      router.replace('/home/store')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: '100dvh', background: "transparent", overflowX: 'hidden' }}>
      <div className="pc-form page-w gutter" style={{ margin: '0 auto', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 64 }}>
        <PageHead title="系列店を作成" />

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 24 }}>
          <button type="button" onClick={() => fileInputRef.current?.click()} aria-label="アイコンを変更" className="pressable"
            style={{ position: 'relative', width: 104, height: 104, padding: 0, border: 0, borderRadius: '50%', background: 'none', cursor: 'pointer' }}>
            {previewUrl
              ? <img src={previewUrl} alt="" style={{ width: 104, height: 104, objectFit: 'cover', borderRadius: '50%', boxShadow: '0 0 0 1px var(--hairline)' }} />
              : <span style={{ width: 104, height: 104, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--paper)', boxShadow: '0 0 0 1px var(--hairline)', color: 'var(--label3)' }}><Store size={40} strokeWidth={1.6} aria-hidden /></span>}
            <span className="fill-key" style={{ position: 'absolute', right: 0, bottom: 0, width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 3px #FCF7DD' }}><Camera size={16} strokeWidth={2.2} aria-hidden /></span>
          </button>
          <p style={{ fontSize: 12, color: 'var(--label3)', marginTop: 12 }}>タップしてアイコンを変更（任意）</p>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} />
        </div>

        <p className="f-h">基本情報</p>
        <div className="f-group">
          <label className="f-row" style={missingFields.name ? { background: 'rgba(198, 40, 40, 0.08)' } : undefined}>
            <span style={{ flexShrink: 0 }}>正式な店舗名<span style={{ color: '#C62828' }}> *</span></span>
            <input type="text" aria-label="店舗名（正式名称）" aria-invalid={!!missingFields.name} value={name} onChange={e => setName(e.target.value)} placeholder="例: KQ直方店" style={{ flex: 1 }} />
          </label>
          <label className="f-row" style={missingFields.postalCode ? { background: 'rgba(198, 40, 40, 0.08)' } : undefined}>
            <span style={{ flexShrink: 0 }}>郵便番号<span style={{ color: '#C62828' }}> *</span></span>
            <input type="text" aria-label="郵便番号" aria-invalid={!!missingFields.postalCode} value={postalCode} onChange={e => setPostalCode(e.target.value)} placeholder="例: 800-0000" style={{ flex: 1 }} />
          </label>
          <label className="f-row" style={missingFields.addressLine ? { background: 'rgba(198, 40, 40, 0.08)' } : undefined}>
            <span style={{ flexShrink: 0 }}>住所、丁目<span style={{ color: '#C62828' }}> *</span></span>
            <input type="text" aria-label="住所、丁目" aria-invalid={!!missingFields.addressLine} value={addressLine} onChange={e => setAddressLine(e.target.value)} placeholder="例: 福岡県直方市○○" style={{ flex: 1 }} />
          </label>
          <label className="f-row" style={missingFields.addressDetail ? { background: 'rgba(198, 40, 40, 0.08)' } : undefined}>
            <span style={{ flexShrink: 0 }}>番地・建物名<span style={{ color: '#C62828' }}> *</span></span>
            <input type="text" aria-label="番地・建物名" aria-invalid={!!missingFields.addressDetail} value={addressDetail} onChange={e => setAddressDetail(e.target.value)} placeholder="例: 1-1 ○○ビル" style={{ flex: 1 }} />
          </label>
        </div>
        <p className="f-note">* は必須項目です。系列店は同一ログインアカウントで管理できます。プレイヤーの店内通貨は全系列店で共有されます。</p>

        <p className="f-h">店舗の説明</p>
        <div className="f-group">
          <div className="f-row is-stack" style={{ padding: '4px 16px' }}>
            <textarea aria-label="店舗の説明" value={description} onChange={e => setDescription(e.target.value)} placeholder="定休日や、どんなお店なのかなど" rows={3} style={{ resize: 'none' }} />
          </div>
        </div>

        <p className="f-h">リングゲームのブラインド（任意）</p>
        <div className="f-group">
          <label className="f-row"><span style={{ flexShrink: 0 }}>SB</span><input aria-label="スモールブラインド" type="number" inputMode="numeric" min={0} value={ringBlindSb} onChange={e => setRingBlindSb(e.target.value)} placeholder="5" style={{ flex: 1 }} /></label>
          <label className="f-row"><span style={{ flexShrink: 0 }}>BB</span><input aria-label="ビッグブラインド" type="number" inputMode="numeric" min={0} value={ringBlindBb} onChange={e => setRingBlindBb(e.target.value)} placeholder="10" style={{ flex: 1 }} /></label>
        </div>

        {error && <p role="alert" className="f-note" style={{ fontWeight: 600, color: '#C62828' }}>{error}</p>}
        <button type="button" disabled={loading} onClick={saveProfile} className="a-cap is-main" style={{ width: '100%', marginTop: 24 }}>
          {loading ? <Loader size={24} light /> : '系列店を作成する'}
        </button>
      </div>
    </div>
  )
}

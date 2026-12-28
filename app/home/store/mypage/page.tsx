"use client"

import AppleSheet from "@/components/AppleSheet"
import AppleDialog from "@/components/AppleDialog"
import { showToast } from "@/lib/toast"
import Loader from "@/components/Loader"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { signOut } from "firebase/auth"
import { auth, db } from "@/lib/firebase"
import { deleteField, doc, getDoc, onSnapshot, setDoc } from "firebase/firestore"
import { resizeImageToDataUrl } from "@/lib/image"
import { Camera, ChevronRight, Globe, Lock, LogOut, Store } from "lucide-react"
import { FaInstagram, FaXTwitter } from "react-icons/fa6"
import HomeHeader from "@/components/HomeHeader"

import StoreBottomNav from "@/components/StoreBottomNav"
import { isSubscriptionActive, subscriptionPlanLabel } from "@/lib/subscription-client"

type StoreProfile = {
  name?: string
  iconUrl?: string
  description?: string
  postalCode?: string
  addressLine?: string
  addressDetail?: string
  address?: string
}

export default function StoreMyPage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [profile, setProfile] = useState<StoreProfile>({})
  const [storeId, setStoreId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState("")
  const [draftDescription, setDraftDescription] = useState("")
  const [draftPostalCode, setDraftPostalCode] = useState("")
  const [draftAddressLine, setDraftAddressLine] = useState("")
  const [draftAddressDetail, setDraftAddressDetail] = useState("")
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [editingField, setEditingField] = useState<
    "name" | "description" | "postalCode" | "addressLine" | "addressDetail" | null
  >(null)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [saving, setSaving] = useState(false)
  const [savingIcon, setSavingIcon] = useState(false)
  const [email, setEmail] = useState("")
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [blindSb, setBlindSb] = useState("")
  const [blindBb, setBlindBb] = useState("")
  const [blindError, setBlindError] = useState("")
  const [blindSuccess, setBlindSuccess] = useState("")
  const [subscription, setSubscription] = useState<any>(null)
  /** 権限を付けてもらったプレイヤーが開いている(オーナーではない) */
  const [isManager, setIsManager] = useState(false)
  const [billingLoading, setBillingLoading] = useState(false)
  const [billingError, setBillingError] = useState("")
  const [billingSuccess, setBillingSuccess] = useState("")
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)

  const [draftInstagram, setDraftInstagram] = useState("")
  const [draftSnsX, setDraftSnsX] = useState("")
  const [draftSnsWeb, setDraftSnsWeb] = useState("")
  const [snsError, setSnsError] = useState("")
  const [snsSuccess, setSnsSuccess] = useState("")
  const [snsSaving, setSnsSaving] = useState(false)

  const MAX_ICON_SIZE = 5 * 1024 * 1024
  const MAX_ICON_EDGE = 200
  const ICON_QUALITY = 0.7
  const MAX_DATA_URL_LENGTH = 900000

  useEffect(() => {
    const fetchProfile = async () => {
      const user = auth.currentUser
      if (!user) return
      const snap = await getDoc(doc(db, "users", user.uid))
      const data = snap.data() ?? {}
      // 権限を付けてもらったプレイヤー(managerUids)も店舗のマイページを開ける(オーナー指定・2026-11-10)。
      // ただし解約・アカウント削除はオーナーだけなので隠し、プレイヤー自身の名前・アイコンは書き換えない(isManager)
      if (data.role !== "store") {
        const sid = typeof data.storeId === "string" ? data.storeId : null
        const st = sid ? (await getDoc(doc(db, "stores", sid)).catch(() => null))?.data() : null
        const ok = !!st && Array.isArray(st.managerUids) && st.managerUids.includes(user.uid)
        if (!ok) { router.replace("/home/mypage"); return }
        setIsManager(true)
        setStoreId(sid)
        setEmail(user.email ?? "")
        setProfile({})
        return
      }
      setStoreId(data.storeId ?? null)
      setEmail(user.email ?? "")
      setProfile(data)
      setDraftName(data.name ?? "")
      setDraftDescription(data.description ?? "")
      setDraftPostalCode(data.postalCode ?? "")
      setDraftAddressLine(data.addressLine ?? "")
      setDraftAddressDetail(data.addressDetail ?? "")
    }

    fetchProfile()
  }, [])

  useEffect(() => {
    const fetchStore = async () => {
      if (!storeId) return
      const snap = await getDoc(doc(db, "stores", storeId))
      if (!snap.exists()) return
      const data = snap.data() ?? {}
      setProfile(prev => ({
        ...prev,
        name: data.name ?? prev.name,
        iconUrl: data.iconUrl ?? prev.iconUrl,
        description: data.description ?? prev.description,
        postalCode: data.postalCode ?? prev.postalCode,
        addressLine: data.addressLine ?? prev.addressLine,
        addressDetail: data.addressDetail ?? prev.addressDetail,
        address: data.address ?? prev.address,
      }))
      setDraftName(data.name ?? "")
      setDraftDescription(data.description ?? "")
      setDraftPostalCode(data.postalCode ?? "")
      setDraftAddressLine(data.addressLine ?? "")
      setDraftAddressDetail(data.addressDetail ?? "")
      setBlindSb(typeof data.ringBlindSb === "number" ? `${data.ringBlindSb}` : "")
      setBlindBb(typeof data.ringBlindBb === "number" ? `${data.ringBlindBb}` : "")
      setDraftInstagram(data.snsInstagram ?? "")
      setDraftSnsX(data.snsX ?? "")
      setDraftSnsWeb(data.snsWeb ?? "")
    }

    fetchStore()
  }, [storeId])

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const openIconPicker = () => {
    setError("")
    setSuccess("")
    fileInputRef.current?.click()
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] ?? null
    event.target.value = ""
    if (!nextFile) return
    if (nextFile.size > MAX_ICON_SIZE) {
      setError("画像サイズが大きすぎます（5MBまで）")
      return
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    void uploadIcon(nextFile)
  }

  const uploadIcon = async (nextFile: File) => {
    const user = auth.currentUser
    if (!user || !storeId || savingIcon) return
    setError("")
    setSuccess("")
    setSavingIcon(true)

    try {
      const dataUrl = await resizeImageToDataUrl(nextFile, MAX_ICON_EDGE, ICON_QUALITY)
      if (dataUrl.length > MAX_DATA_URL_LENGTH) {
        throw new Error("画像サイズが大きすぎます（小さめの画像を選択してください）")
      }

      setPreviewUrl(dataUrl)
      await setDoc(doc(db, "stores", storeId), { iconUrl: dataUrl }, { merge: true })
      if (!isManager) await setDoc(doc(db, "users", user.uid), { iconUrl: dataUrl }, { merge: true })

      setProfile(prev => ({ ...prev, iconUrl: dataUrl }))
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl)
      }
      setSuccess("アイコンを更新しました")
    } catch (e: any) {
      setError(e.message || "アイコンの更新に失敗しました")
    } finally {
      setSavingIcon(false)
    }
  }

  const saveProfile = async () => {
    const user = auth.currentUser
    if (!user || !storeId) return
    if (editingField === "name" && !draftName.trim()) {
      setError("店舗名を入力してください")
      return
    }

    setError("")
    setSuccess("")
    setSaving(true)

    try {
      const nextAddress = `${draftPostalCode.trim()} ${draftAddressLine.trim()} ${draftAddressDetail.trim()}`.trim()
      const updatePayload: Record<string, string> = {}

      if (editingField === "name") updatePayload.name = draftName.trim()
      if (editingField === "description") updatePayload.description = draftDescription.trim()
      if (editingField === "postalCode") updatePayload.postalCode = draftPostalCode.trim()
      if (editingField === "addressLine") updatePayload.addressLine = draftAddressLine.trim()
      if (editingField === "addressDetail") updatePayload.addressDetail = draftAddressDetail.trim()

      if (editingField === "postalCode" || editingField === "addressLine" || editingField === "addressDetail") {
        updatePayload.address = nextAddress
      }

      await setDoc(doc(db, "stores", storeId), updatePayload, { merge: true })
      if (!isManager) await setDoc(doc(db, "users", user.uid), updatePayload, { merge: true })

      setProfile(prev => ({ ...prev, ...updatePayload }))
      setEditingField(null)
      setSuccess("保存しました")
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const saveBlindSettings = async () => {
    if (!storeId) return
    setBlindError("")
    setBlindSuccess("")

    const sbRaw = blindSb.trim()
    const bbRaw = blindBb.trim()
    if (!sbRaw && !bbRaw) {
      await setDoc(
        doc(db, "stores", storeId),
        { ringBlindSb: deleteField(), ringBlindBb: deleteField() },
        { merge: true }
      )
      setBlindSuccess("保存しました")
      return
    }

    if (!sbRaw || !bbRaw) {
      setBlindError("SBとBBを両方入力してください")
      return
    }

    const sbValue = Number(sbRaw)
    const bbValue = Number(bbRaw)
    if (!Number.isInteger(sbValue) || !Number.isInteger(bbValue) || sbValue < 0 || bbValue < 0) {
      setBlindError("0以上の整数で入力してください")
      return
    }

    await setDoc(
      doc(db, "stores", storeId),
      { ringBlindSb: sbValue, ringBlindBb: bbValue },
      { merge: true }
    )
    setBlindSuccess("保存しました")
  }

  useEffect(() => {
    if (!storeId) return
    const unsub = onSnapshot(doc(db, "stores", storeId), snap => {
      const d: Record<string, any> = snap.data() ?? {}
      const nested = d.subscription ?? {}
      const status = nested.status ?? d["subscription.status"]
      const sub = status ? {
        status,
        plan: nested.plan ?? d["subscription.plan"],
        interval: nested.interval ?? d["subscription.interval"],
        currentPeriodEnd: nested.currentPeriodEnd ?? d["subscription.currentPeriodEnd"],
        cancelAtPeriodEnd: nested.cancelAtPeriodEnd ?? d["subscription.cancelAtPeriodEnd"],
        stripeCustomerId: nested.stripeCustomerId ?? d["subscription.stripeCustomerId"],
        stripeSubscriptionId: nested.stripeSubscriptionId ?? d["subscription.stripeSubscriptionId"],
        provider: nested.provider,
      } : null
      setSubscription(sub)
    }, () => {})
    return () => unsub()
  }, [storeId])

  const cancelSubscription = async () => {
    setBillingLoading(true)
    setBillingError("")
    setBillingSuccess("")
    try {
      const user = auth.currentUser
      if (!user) return
      const token = await user.getIdToken()
      const res = await fetch("/api/stripe/cancel-subscription", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (!res.ok) { setBillingError(data.error ?? "エラーが発生しました"); return }
      setShowCancelConfirm(false)
      setBillingSuccess("キャンセルを受け付けました。期間終了まで引き続きご利用いただけます。")
    } catch {
      setBillingError("エラーが発生しました")
    } finally {
      setBillingLoading(false)
    }
  }

  const resumeSubscription = async () => {
    setBillingLoading(true)
    setBillingError("")
    setBillingSuccess("")
    try {
      const user = auth.currentUser
      if (!user) return
      const token = await user.getIdToken()
      const res = await fetch("/api/stripe/resume-subscription", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (!res.ok) { setBillingError(data.error ?? "エラーが発生しました"); return }
      setBillingSuccess("サブスクリプションを再開しました。")
    } catch {
      setBillingError("エラーが発生しました")
    } finally {
      setBillingLoading(false)
    }
  }

  const openPortal = async () => {
    setBillingLoading(true)
    setBillingError("")
    try {
      const user = auth.currentUser
      if (!user) return
      const token = await user.getIdToken()
      const res = await fetch("/api/stripe/create-portal-session", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (!res.ok) { setBillingError(data.error ?? "エラーが発生しました"); return }
      window.location.href = data.url
    } catch {
      setBillingError("エラーが発生しました")
    } finally {
      setBillingLoading(false)
    }
  }

  const saveSns = async () => {
    if (!storeId) return
    setSnsError("")
    setSnsSuccess("")
    setSnsSaving(true)
    try {
      const payload = {
        snsInstagram: draftInstagram.trim(),
        snsX: draftSnsX.trim(),
        snsWeb: draftSnsWeb.trim(),
      }
      await setDoc(doc(db, "stores", storeId), payload, { merge: true })
      setSnsSuccess("保存しました")
    } catch {
      setSnsError("保存に失敗しました")
    } finally {
      setSnsSaving(false)
    }
  }

  const logout = async () => {
    await signOut(auth)
    router.replace("/login")
  }

  const deleteAccount = async () => {
    const user = auth.currentUser
    if (!user) {
      showToast("ユーザー情報が取得できません。もう一度ログインしてください。")
      return
    }

    try {
      setIsDeleting(true)
      await setDoc(doc(db, "users", user.uid), { deletedAt: new Date() }, { merge: true })
      await user.delete()
      showToast("アカウントを削除しました", "ok")
      router.replace("/login")
    } catch (e) {
      console.error("delete account failed", e)
      // Firebase はログインから時間が経つと削除を断る(auth/requires-recent-login)。理由を伝える。
      const code = (e as { code?: string })?.code
      showToast(code === "auth/requires-recent-login"
        ? "安全のため、もう一度ログインしてから削除してください"
        : "削除できませんでした。時間をおいてもう一度お試しください")
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <>
    <main className="store-mypage min-h-screen pb-32" style={{ background: "transparent", position: 'relative', zIndex: 1 }}>
      <HomeHeader homePath="/home/store" myPagePath="/home/store/mypage" variant="store" />

      <div className="pc-wide pc-cols2 pc-span-first page-w gutter mx-auto">
        <h1 className="font-display term-prompt tech-caret" style={{ padding: '32px 4px 16px', fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.3, color: 'var(--label)' }}>店舗設定</h1>

        {/* PC では左にプロフィールと SNS、右にブラインド・サブスクリプション・アカウント(オーナー指定)。
            スマホでは囲みを display: contents にして、これまでどおり縦 1 列(並び順は CSS の order)。 */}
        <div className="sm-col sm-col-left">
          {/* 店舗のアイコンと名前 */}
          <div className="sm-profile">
            <div className="face-store" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: 24, padding: '24px 16px', borderRadius: 20, boxShadow: 'var(--card-shadow)' }}>
              <button type="button" onClick={openIconPicker} disabled={savingIcon} aria-label="アイコンを編集" className="pressable" style={{ position: 'relative', width: 104, height: 104, padding: 0, border: 0, borderRadius: '50%', background: 'none', cursor: 'pointer' }}>
                {previewUrl || profile.iconUrl
                  ? <img src={previewUrl ?? profile.iconUrl} alt="" style={{ width: 104, height: 104, borderRadius: '50%', objectFit: 'cover', boxShadow: '0 0 0 1px var(--hairline), 0 10px 28px -10px rgba(58,50,16,0.5)' }} />
                  : <span style={{ width: 104, height: 104, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--paper)', boxShadow: '0 0 0 1px var(--hairline)', color: 'var(--label3)' }}><Store size={40} strokeWidth={1.6} aria-hidden /></span>}
                {savingIcon && <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40"><Loader size={32} light /></span>}
                <span className="fill-key" style={{ position: 'absolute', right: 0, bottom: 0, width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 3px #FCF7DD' }}><Camera size={16} strokeWidth={2.2} aria-hidden /></span>
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              <p style={{ marginTop: 16, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.3, overflowWrap: 'anywhere', color: 'var(--label)' }}>{profile.name ?? ""}</p>
              <p style={{ marginTop: 4, fontSize: 13, color: 'var(--label3)', overflowWrap: 'anywhere' }}>{email}</p>
            </div>

            <div className="f-group">
              {([
                ["name", "店舗名", profile.name],
                ["description", "店舗の説明", profile.description],
                ["postalCode", "郵便番号", profile.postalCode],
                ["addressLine", "住所、丁目", profile.addressLine],
                ["addressDetail", "番地・建物名", profile.addressDetail],
              ] as const).map(([key, label, value]) => (
                <button key={key} type="button" className="f-row" onClick={() => { setError(""); setEditingField(key) }} aria-label={`${label}を編集`}>
                  <span style={{ flexShrink: 0 }}>{label}</span>
                  <span className="f-v" style={{ overflowWrap: 'anywhere', ...(key === 'description' ? { overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', fontSize: 14 } as React.CSSProperties : {}) }}>{value || '未設定'}</span>
                  <ChevronRight size={17} className="f-chev" aria-hidden />
                </button>
              ))}
            </div>
            {error && !editingField && <Note ok={false}>{error}</Note>}
            {success && <Note ok>{success}</Note>}
          </div>

          {/* SNS */}
          <div className="sm-sns">
            <p className="f-h">SNS・外部リンク</p>
            <div className="f-group">
              {([
                [<FaInstagram key="i" size={18} />, 'Instagram URL', draftInstagram, setDraftInstagram, 'https://www.instagram.com/yourstore'],
                [<FaXTwitter key="x" size={17} />, 'X URL', draftSnsX, setDraftSnsX, 'https://x.com/yourstore'],
                [<Globe key="w" size={18} strokeWidth={2} />, 'Webサイト URL', draftSnsWeb, setDraftSnsWeb, 'https://yourstore.com'],
              ] as const).map(([icon, label, value, set, ph]) => (
                <label key={label} className="f-row has-ico">
                  <span className="f-i" aria-hidden style={{ color: 'var(--label)' }}>{icon}</span>
                  <input type="url" value={value} onChange={e => set(e.target.value)} aria-label={label} placeholder={ph} style={{ flex: 1, textAlign: 'left' }} />
                </label>
              ))}
              <button type="button" onClick={saveSns} disabled={snsSaving} className="f-row is-main is-center">{snsSaving ? "保存中..." : "SNSリンクを保存"}</button>
            </div>
            <p className="f-note">入力したリンクはプレイヤーのスケジュール画面に表示されます</p>
            {snsError && <Note ok={false}>{snsError}</Note>}
            {snsSuccess && <Note ok>{snsSuccess}</Note>}
          </div>

        </div>
        <div className="sm-col sm-col-right">
          {/* ブラインド */}
          <div className="sm-blind">
            <p className="f-h">ブラインド設定</p>
            <div className="f-group">
              <label className="f-row"><span style={{ flexShrink: 0 }}>SB</span><input type="number" inputMode="numeric" min={0} value={blindSb} onChange={e => setBlindSb(e.target.value)} aria-label="SB" placeholder="例: 5" style={{ flex: 1 }} /></label>
              <label className="f-row"><span style={{ flexShrink: 0 }}>BB</span><input type="number" inputMode="numeric" min={0} value={blindBb} onChange={e => setBlindBb(e.target.value)} aria-label="BB" placeholder="例: 10" style={{ flex: 1 }} /></label>
              <button type="button" onClick={saveBlindSettings} className="f-row is-main is-center">ブラインドを保存</button>
            </div>
            <p className="f-note">空欄で保存すると解除されます</p>
            {blindError && <Note ok={false}>{blindError}</Note>}
            {blindSuccess && <Note ok>{blindSuccess}</Note>}
          </div>

          {/* サブスクリプション */}
          <div className="sm-sub" style={isManager ? { display: 'none' } : undefined}>
            <p className="f-h">サブスクリプション</p>
            {subscription ? (
              <>
                <div className="f-group">
                  <div className="f-row"><span className="f-l">プラン</span>
                    <span className="f-v"><b style={{ color: 'var(--label)' }}>{subscriptionPlanLabel(subscription)}</b>{subscription.provider !== "admin_free" && ` ${subscription.interval === "yearly" ? "年払い" : "月払い"}`}</span></div>
                  <div className="f-row"><span className="f-l">ステータス</span>
                    {isSubscriptionActive(subscription) && !subscription.cancelAtPeriodEnd && <span className="f-v" style={{ fontWeight: 600, color: '#1E7B34' }}>有効</span>}
                    {isSubscriptionActive(subscription) && subscription.cancelAtPeriodEnd && <span className="f-v" style={{ fontWeight: 600, color: '#8A4B00' }}>キャンセル予定</span>}
                    {subscription.status === "past_due" && <span className="f-v" style={{ fontWeight: 600, color: '#C62828' }}>支払い失敗</span>}
                    {!isSubscriptionActive(subscription) && subscription.status !== "past_due" && <span className="f-v" style={{ fontWeight: 600 }}>停止中</span>}
                  </div>
                  {subscription.currentPeriodEnd && (
                    <div className="f-row"><span style={{ flexShrink: 0 }}>{subscription.provider === "admin_free" ? "無料期間終了日" : subscription.cancelAtPeriodEnd ? "終了日" : "次回更新日"}</span>
                      <span className="f-v">{new Date(subscription.currentPeriodEnd * 1000).toLocaleString("ja-JP", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span></div>
                  )}
                  {subscription.provider === "admin_free" ? null : subscription.provider === "apple_iap" ? (
                    <a href="itms-apps://apps.apple.com/account/subscriptions" className="f-row is-main"><span className="f-l">サブスクリプションを管理（App Store）</span><ChevronRight size={17} className="f-chev" aria-hidden /></a>
                  ) : subscription.provider === "google_play" ? (
                    <a href="https://play.google.com/store/account/subscriptions" target="_blank" rel="noopener noreferrer" className="f-row is-main"><span className="f-l">サブスクリプションを管理（Google Play）</span><ChevronRight size={17} className="f-chev" aria-hidden /></a>
                  ) : (<>
                    <button type="button" onClick={openPortal} disabled={billingLoading} className="f-row is-main">{billingLoading ? "処理中..." : "カードを変更"}</button>
                    {subscription.status === "active" && !subscription.cancelAtPeriodEnd && (
                      <button type="button" onClick={() => setShowCancelConfirm(true)} disabled={billingLoading} className="f-row is-red">サブスクリプションをキャンセル</button>
                    )}
                    {subscription.status === "active" && subscription.cancelAtPeriodEnd && (
                      <button type="button" onClick={resumeSubscription} disabled={billingLoading} className="f-row is-main">{billingLoading ? "処理中..." : "サブスクリプションを再開"}</button>
                    )}
                  </>)}
                </div>
                {subscription.provider === "admin_free" && <p className="f-note">運営による無料期間が適用されています。終了日を過ぎると自動的に停止します。</p>}
                {subscription.provider === "apple_iap" && <p className="f-note">ご契約はApp Storeで管理されています。変更・キャンセルはiOSの「設定」アプリまたはApp Storeから行えます。</p>}
                {subscription.provider === "google_play" && <p className="f-note">ご契約はGoogle Playで管理されています。変更・キャンセルはPlayストアから行えます。</p>}
                {billingError && <Note ok={false}>{billingError}</Note>}
                {billingSuccess && <Note ok>{billingSuccess}</Note>}
                {!isSubscriptionActive(subscription) && (
                  <button type="button" onClick={() => router.push("/home/store/billing")} disabled={billingLoading} className="a-cap is-main" style={{ width: '100%', marginTop: 16 }}>プランを再開する</button>
                )}
              </>
            ) : (
              <div className="f-group">
                <p style={{ padding: '20px 16px 4px', textAlign: 'center', fontSize: 14, color: 'var(--label2)' }}>有効なサブスクリプションがありません</p>
                <div style={{ padding: 16 }}><button type="button" onClick={() => router.push("/home/store/billing")} className="a-cap is-main" style={{ width: '100%' }}>プランを選択</button></div>
              </div>
            )}
          </div>

          {/* アカウントの操作。ログアウトは黒い塊にせず、ほかのカードと同じ白い面にそろえる(オーナー指定)。
              アカウント削除はボタンにせず、カードの下に小さな文字で置く(押し間違いを防ぎ、主役を奪わない)。 */}
          <div className="sm-account" style={{ marginTop: 28 }}>
            <div className="f-group">
              <button type="button" onClick={() => router.push("/home/store/mypage/password")} className="f-row has-ico">
                <span className="f-i"><Lock size={18} strokeWidth={2} aria-hidden /></span><span className="f-l">パスワード変更</span><ChevronRight size={17} className="f-chev" aria-hidden />
              </button>
              <button type="button" onClick={logout} className="f-row has-ico">
                <span className="f-i"><LogOut size={18} strokeWidth={2} aria-hidden /></span><span className="f-l">ログアウト</span>
              </button>
            </div>
            <div style={{ textAlign: 'center', marginTop: 16, display: isManager ? 'none' : undefined }}>
              <button type="button" onClick={() => setShowDeleteConfirm(true)} className="a-txt" style={{ fontSize: 13, fontWeight: 400, color: '#C62828' }}>アカウントを削除</button>
            </div>
          </div>

        </div>
      </div>

      {/* 1 項目ずつの編集 */}
      <AppleSheet open={!!editingField} onClose={() => {
        // やめたら書きかけを戻す(残すと、次に別の欄を保存したとき住所へ混ざる)
        setDraftName(profile.name ?? ""); setDraftDescription(profile.description ?? ""); setDraftPostalCode(profile.postalCode ?? "")
        setDraftAddressLine(profile.addressLine ?? ""); setDraftAddressDetail(profile.addressDetail ?? "")
        setEditingField(null); setError("")
      }} locked={saving} zIndex={300}
        title={editingField ? FIELD_LABEL[editingField] : ''} confirm={{ onClick: saveProfile, busy: saving, label: "保存する" }}>
        <div className="f-group">
          <div className={editingField === "description" ? "f-row is-stack" : "f-row"} style={{ padding: '4px 16px' }}>
            {editingField === "name" && <input type="text" aria-label="店舗名" value={draftName} onChange={e => setDraftName(e.target.value)} style={{ flex: 1, textAlign: 'left' }} autoFocus />}
            {editingField === "description" && <textarea aria-label="店舗の説明" value={draftDescription} onChange={e => setDraftDescription(e.target.value)} rows={5} style={{ resize: 'none' }} autoFocus />}
            {editingField === "postalCode" && <input type="text" aria-label="郵便番号" value={draftPostalCode} onChange={e => setDraftPostalCode(e.target.value)} style={{ flex: 1, textAlign: 'left' }} autoFocus />}
            {editingField === "addressLine" && <input type="text" aria-label="住所、丁目" value={draftAddressLine} onChange={e => setDraftAddressLine(e.target.value)} style={{ flex: 1, textAlign: 'left' }} autoFocus />}
            {editingField === "addressDetail" && <input type="text" aria-label="番地、マンション名、号室など" value={draftAddressDetail} onChange={e => setDraftAddressDetail(e.target.value)} style={{ flex: 1, textAlign: 'left' }} autoFocus />}
          </div>
        </div>
        {editingField === "addressDetail" && <p className="f-note">番地、マンション名、号室など</p>}
        {error && <Note ok={false}>{error}</Note>}
      </AppleSheet>

      <AppleDialog open={showCancelConfirm} onClose={() => setShowCancelConfirm(false)} dismissible={!billingLoading} title="サブスクリプションをキャンセルしますか？" message="期間終了まで引き続きご利用いただけます。"
        actions={[
          { label: '戻る', onClick: () => setShowCancelConfirm(false), disabled: billingLoading },
          { label: billingLoading ? '処理中...' : 'キャンセルする', kind: 'danger', onClick: cancelSubscription, disabled: billingLoading },
        ]} />

      <AppleDialog open={showDeleteConfirm} onClose={() => setShowDeleteConfirm(false)} dismissible={!isDeleting} title="本当にアカウントを削除しますか？"
        message="この操作は取り消せません。保持チップやレートも失われ、すべてのデータが完全に削除されます。"
        actions={[
          { label: 'キャンセル', onClick: () => setShowDeleteConfirm(false), disabled: isDeleting },
          { label: isDeleting ? '削除中...' : '削除する', kind: 'danger', onClick: deleteAccount, disabled: isDeleting },
        ]} />

      {/* Bottom Navigation */}
      <StoreBottomNav />
    </main>
    </>
  )
}

const FIELD_LABEL = { name: "店舗名", description: "店舗の説明", postalCode: "郵便番号", addressLine: "住所、丁目", addressDetail: "番地・建物名" } as const

/** 保存できた・できなかったの一行 */
function Note({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <p role={ok ? "status" : "alert"} className="f-note" style={{ fontWeight: 600, color: ok ? "#1E7B34" : "#C62828" }}>{children}</p>
}

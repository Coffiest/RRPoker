"use client"

import { ChevronRight } from "lucide-react"
import PageHead from "@/components/PageHead"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth"
import { auth, db } from "@/lib/firebase"
import { doc, getDoc, setDoc } from "firebase/firestore"
import { resizeImageToDataUrl } from "@/lib/image"
import HomeHeader from "@/components/HomeHeader"

const UNIT_OPTIONS = ["$", "チップ", "単位なし", "その他"]

export default function StoreSettingsPage() {
  const router = useRouter()
  const [storeId, setStoreId] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [address, setAddress] = useState("")
  const [unit, setUnit] = useState("チップ")
  const [customUnit, setCustomUnit] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const MAX_ICON_SIZE = 5 * 1024 * 1024
  const MAX_ICON_EDGE = 200
  const ICON_QUALITY = 0.7
  const MAX_DATA_URL_LENGTH = 900000

  useEffect(() => {
    const fetchProfile = async () => {
      const user = auth.currentUser
      if (!user) return
      const userSnap = await getDoc(doc(db, "users", user.uid))
      const data = userSnap.data()
      setStoreId(data?.storeId ?? null)
      setName(data?.name ?? "")
      setAddress(data?.address ?? "")
      setUnit(data?.chipUnitLabel ?? "チップ")
    }

    fetchProfile()
  }, [])

  const saveProfile = async () => {
    const user = auth.currentUser
    if (!user || !storeId) return
    setError("")
    setSuccess("")

    try {
      let iconUrl: string | undefined
      if (file) {
        if (file.size > MAX_ICON_SIZE) {
          throw new Error("画像サイズが大きすぎます（5MBまで）")
        }
        const dataUrl = await resizeImageToDataUrl(file, MAX_ICON_EDGE, ICON_QUALITY)
        if (dataUrl.length > MAX_DATA_URL_LENGTH) {
          throw new Error("画像サイズが大きすぎます（小さめの画像を選択してください）")
        }
        iconUrl = dataUrl
      }

      const chipUnitLabel = unit === "その他" ? customUnit : unit

      await setDoc(
        doc(db, "stores", storeId),
        { name, address, chipUnitLabel, ...(iconUrl ? { iconUrl } : {}) },
        { merge: true }
      )
      await setDoc(
        doc(db, "users", user.uid),
        { name, address, chipUnitLabel, ...(iconUrl ? { iconUrl } : {}) },
        { merge: true }
      )

      setSuccess("保存しました")
    } catch (e: any) {
      setError(e.message)
    }
  }

  const changePassword = async () => {
    const user = auth.currentUser
    if (!user || !user.email) return
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("すべてのパスワード欄を入力してください")
      return
    }
    if (newPassword !== confirmPassword) {
      setError("新しいパスワードが一致しません")
      return
    }

    setError("")
    setSuccess("")

    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword)
      await reauthenticateWithCredential(user, credential)
      await updatePassword(user, newPassword)
      setSuccess("パスワードを変更しました")
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <main className="min-h-screen pb-24">
      <HomeHeader homePath="/home/store" myPagePath="/home/store/mypage" variant="store" />
      <div className="pc-form page-w gutter mx-auto">
        <PageHead title="設定" />

        <div className="f-group">
          <label className="f-row"><span style={{ flexShrink: 0 }}>店舗名</span>
            <input type="text" value={name} onChange={e => setName(e.target.value)} style={{ flex: 1 }} /></label>
            <label className="f-row" style={{ cursor: 'pointer' }}>
              <span style={{ flexShrink: 0 }}>店舗アイコン</span>
              <span className="f-v" style={{ overflowWrap: 'anywhere' }}>{file ? file.name : '画像を選ぶ'}</span>
              <ChevronRight size={17} className="f-chev" aria-hidden />
              <input type="file" accept="image/*" aria-label="店舗アイコン" onChange={e => setFile(e.target.files?.[0] ?? null)} className="sr-only" />
            </label>
          <label className="f-row"><span style={{ flexShrink: 0 }}>住所</span>
            <input type="text" value={address} onChange={e => setAddress(e.target.value)} style={{ flex: 1 }} /></label>
        </div>

        <p className="f-h">チップ単位</p>
        <div className="rr-seg">
          {UNIT_OPTIONS.map(option => (
            <button key={option} type="button" onClick={() => setUnit(option)} aria-pressed={unit === option}>{option}</button>
          ))}
        </div>
        {unit === "その他" && (
          <div className="f-group" style={{ marginTop: 12 }}>
            <label className="f-row"><span style={{ flexShrink: 0 }}>単位</span>
              <input type="text" aria-label="チップ単位" placeholder="単位を入力" value={customUnit} onChange={e => setCustomUnit(e.target.value)} style={{ flex: 1 }} /></label>
          </div>
        )}
        <button type="button" onClick={saveProfile} className="a-cap is-main" style={{ width: '100%', marginTop: 24 }}>保存する</button>
        {error && <p role="alert" className="f-note" style={{ fontWeight: 600, color: '#C62828' }}>{error}</p>}
        {success && <p role="status" className="f-note" style={{ fontWeight: 600, color: '#1E7B34' }}>{success}</p>}

        <p className="f-h" style={{ marginTop: 32 }}>パスワード変更</p>
        <div className="f-group">
          <div className="f-row"><input aria-label="現在のパスワード" type="password" autoComplete="current-password" placeholder="現在のパスワード" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} style={{ flex: 1, textAlign: 'left' }} /></div>
          <div className="f-row"><input aria-label="新しいパスワード" type="password" autoComplete="new-password" placeholder="新しいパスワード" value={newPassword} onChange={e => setNewPassword(e.target.value)} style={{ flex: 1, textAlign: 'left' }} /></div>
          <div className="f-row"><input aria-label="新しいパスワード(確認)" type="password" autoComplete="new-password" placeholder="新しいパスワード（確認）" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} style={{ flex: 1, textAlign: 'left' }} /></div>
          <button type="button" onClick={changePassword} className="f-row is-main is-center">パスワードを変更</button>
        </div>
      </div>
    </main>
  )
}

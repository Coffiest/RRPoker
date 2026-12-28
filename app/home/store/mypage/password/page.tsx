"use client"

import PageHead from "@/components/PageHead"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth"
import { auth } from "@/lib/firebase"
import HomeHeader from "@/components/HomeHeader"

export default function StorePasswordChangePage() {
  const router = useRouter()
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [loading, setLoading] = useState(false)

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
    setLoading(true)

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
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen pb-24">
      <HomeHeader homePath="/home/store" myPagePath="/home/store/mypage" variant="store" />
      <div className="pc-form page-w gutter mx-auto">
        <PageHead title="パスワード変更" />

        <div className="f-group">
          <div className="f-row"><input aria-label="現在のパスワード" type="password" autoComplete="current-password" placeholder="現在のパスワード" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} style={{ flex: 1, textAlign: 'left' }} /></div>
          <div className="f-row"><input aria-label="新しいパスワード" type="password" autoComplete="new-password" placeholder="新しいパスワード" value={newPassword} onChange={e => setNewPassword(e.target.value)} style={{ flex: 1, textAlign: 'left' }} /></div>
          <div className="f-row"><input aria-label="新しいパスワード（確認）" type="password" autoComplete="new-password" placeholder="新しいパスワード（確認）" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} style={{ flex: 1, textAlign: 'left' }} /></div>
        </div>
        {error && <p role="alert" className="f-note" style={{ fontWeight: 600, color: '#C62828' }}>{error}</p>}
        {success && <p role="status" className="f-note" style={{ fontWeight: 600, color: '#1E7B34' }}>{success}</p>}
        <button type="button" onClick={changePassword} disabled={loading} className="a-cap is-main" style={{ width: '100%', marginTop: 24 }}>変更する</button>
      </div>
    </main>
  )
}

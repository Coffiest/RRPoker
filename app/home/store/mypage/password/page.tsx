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

        <div className="section-card">
          <input aria-label="現在のパスワード"
            type="password"
            placeholder="現在のパスワード"
            value={currentPassword}
            onChange={e => setCurrentPassword(e.target.value)}
            className="mt-2 h-12 w-full rounded-2xl border border-gray-200 bg-gray-50 px-4 text-[14px]"
          />
          <input aria-label="新しいパスワード"
            type="password"
            placeholder="新しいパスワード"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            className="mt-4 h-12 w-full rounded-2xl border border-gray-200 bg-gray-50 px-4 text-[14px]"
          />
          <input aria-label="新しいパスワード（確認）"
            type="password"
            placeholder="新しいパスワード（確認）"
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            className="mt-4 h-12 w-full rounded-2xl border border-gray-200 bg-gray-50 px-4 text-[14px]"
          />

          {error && <p className="mt-4 text-center text-[13px] text-[#C62828]">{error}</p>}
          {success && <p className="mt-4 text-center text-[13px] text-[#1E7B34]">{success}</p>}

          <button
            type="button"
            onClick={changePassword}
            disabled={loading}
            className="rr-btn is-solid is-block mt-4" style={{ minHeight: 52 }}
          >
            変更する
          </button>
        </div>
      </div>
    </main>
  )
}

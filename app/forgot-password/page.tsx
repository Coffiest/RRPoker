'use client'

import { useState } from "react"
import { sendPasswordResetEmail } from "firebase/auth"
import { auth } from "@/lib/firebase"
import { useRouter } from "next/navigation"

export default function ForgotPasswordPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const handleResetPassword = async () => {
    if (!email) {
      setError("メールアドレスを入力してください")
      return
    }
    setIsLoading(true)
    try {
      await sendPasswordResetEmail(auth, email)
      setSuccess(true)
      setError("")
    } catch (e: any) {
      setError(e.message)
      setSuccess(false)
    } finally {
      setIsLoading(false)
    }
  }


  return (
    <main className="min-h-screen gutter">
      <div className="mx-auto max-w-sm">
        <div className="pt-[72px] text-center">
          <h1 className="font-display text-[28px] font-semibold leading-tight text-label">
            RRPoker
          </h1>
          <p className="term-comment mt-2 text-[14px] text-label2">パスワード再設定</p>
        </div>

        <div style={{ marginTop: 32 }}>
          <div className="f-group">
            <div className="f-row"><input aria-label="メールアドレス" type="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} disabled={isLoading} style={{ flex: 1, textAlign: 'left' }} /></div>
          </div>
          <button type="button" onClick={handleResetPassword} disabled={isLoading} className="a-cap is-main" style={{ width: '100%', marginTop: 16 }}>
            {isLoading ? "送信中..." : "再設定メールを送信"}
          </button>

          {error && <p className="term-prompt mt-4 text-center text-[13px] text-[#C62828]">{error}</p>}
          {success && (
            <p className="term-prompt-arrow mt-4 text-center text-[13px] text-[#1E7B34]">
              パスワード再設定メールを送信しました。メールをご確認ください。
            </p>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center pb-8 text-[13px] text-label2">
          <button
            type="button"
            onClick={() => router.push("/login")}
            className="a-txt"
          >
            ログインに戻る
          </button>
        </div>
      </div>
    </main>
  )
}

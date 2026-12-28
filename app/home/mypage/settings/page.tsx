"use client"

import PageHead from "@/components/PageHead"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { auth, db } from "@/lib/firebase"
import { doc, getDoc, setDoc } from "firebase/firestore"
import { resizeImageToDataUrl } from "@/lib/image"
import HomeHeader from "@/components/HomeHeader"
import { useLanguage, type Language } from "@/lib/i18n"
import { loadGeoConsent, saveGeoConsent } from "@/lib/geoConsent"

export default function UserSettingsPage() {
  const router = useRouter()
  const { language, setLanguage, t } = useLanguage()
  const [name, setName] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [geoConsent, setGeoConsent] = useState<"granted" | "declined" | null>(null)
  const MAX_ICON_SIZE = 5 * 1024 * 1024
  const MAX_ICON_EDGE = 200
  const ICON_QUALITY = 0.7
  const MAX_DATA_URL_LENGTH = 900000

  // 同意の正本はアカウント側。ホーム画面の確認と必ず同じ答えを見るようにする
  // (別々に持つと、ここでオンにしてもホームがまた聞いてくる、という食い違いが起きる)。
  useEffect(() => {
    const uid = auth.currentUser?.uid
    if (!uid) return
    let cancelled = false
    void loadGeoConsent(uid).then(v => { if (!cancelled) setGeoConsent(v) })
    return () => { cancelled = true }
  }, [])

  // アプリで現在地を「使う / 使わない」の切り替え。端末(OS)の許可そのものは OS の確認で
  // 本人が決めるので、ここに「許可する / 許可しない」とは書かない(App Review 5.1.1(iv))。
  // 「使う」にしたら、その場で OS の確認へ進める(未回答なら確認が出る)。
  const updateGeoConsent = (value: "granted" | "declined") => {
    setGeoConsent(value)
    const uid = auth.currentUser?.uid
    if (uid) void saveGeoConsent(uid, value)
    if (value === "granted" && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(() => {}, () => {}, { timeout: 10000 })
    }
  }

  useEffect(() => {
    const fetchProfile = async () => {
      const user = auth.currentUser
      if (!user) return
      const snap = await getDoc(doc(db, "users", user.uid))
      const data = snap.data()
      setName(data?.name ?? "")
    }

    fetchProfile()
  }, [])

  const saveProfile = async () => {
    const user = auth.currentUser
    if (!user) return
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

      await setDoc(
        doc(db, "users", user.uid),
        { name, ...(iconUrl ? { iconUrl } : {}) },
        { merge: true }
      )

      setSuccess("保存しました")
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <main className="min-h-screen pb-24">
      <HomeHeader homePath="/home" myPagePath="/home/mypage" />
      <div className="pc-form page-w gutter mx-auto">
        <PageHead title="プロフィール編集" />

        <div className="section-card">
          <label className="k-label">ユーザー名</label>
          <input aria-label="ユーザー名"
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className="mt-2 h-12 w-full rounded-2xl border border-gray-200 bg-gray-50 px-4 text-[16px]"
          />

          <div className="mt-4" />
          <label className="k-label">アイコン画像</label>
          <input
            type="file"
            accept="image/*"
            onChange={e => setFile(e.target.files?.[0] ?? null)}
            className="mt-2 w-full text-[14px]"
          />

          <button
            type="button"
            onClick={saveProfile}
            className="mt-4 rr-btn is-solid is-block min-h-[48px]"
          >
            プロフィールを保存
          </button>
        </div>

        {error && <p className="mt-4 text-center text-[13px] text-[#C62828]">{error}</p>}
        {success && <p className="mt-4 text-center text-[13px] text-[#1E7B34]">{success}</p>}

        <div className="mt-6 section-card">
          <label className="k-label">{t('settings.language')}</label>
          <p className="mt-1 text-[11px] text-label3">{t('settings.languageNote')}</p>
          <div className="rr-seg mt-4" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            {([{ v: 'ja' as Language, label: t('common.japanese') }, { v: 'en' as Language, label: t('common.english') }]).map(opt => (
              <button
                key={opt.v}
                type="button"
                onClick={() => setLanguage(opt.v)}
                aria-pressed={language === opt.v}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 section-card">
          <label className="k-label">位置情報の利用</label>
          <p className="mt-1 text-[11px] text-label3">近くの店舗を距離順に表示するために使用します</p>
          <div className="rr-seg mt-4" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <button
              type="button"
              onClick={() => updateGeoConsent("granted")}
              aria-pressed={geoConsent === "granted"}
            >
              使う
            </button>
            <button
              type="button"
              onClick={() => updateGeoConsent("declined")}
              aria-pressed={geoConsent === "declined"}
            >
              使わない
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => router.push('/home/mypage/password')}
          className="mt-6 rr-btn is-solid is-block min-h-[48px]"
        >
          パスワード変更
        </button>

        <button
          type="button"
          onClick={() => window.open('/privacy', '_blank')}
          className="mt-4 rr-btn is-mute is-block min-h-[48px]"
        >
          {t('common.privacyPolicy')}
        </button>

        {/* アカウント連携ボタン削除済み */}
      </div>
    </main>
  )
}

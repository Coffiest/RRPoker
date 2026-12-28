"use client"

import { ChevronRight } from "lucide-react"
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

        <div className="f-group">
          <label className="f-row"><span style={{ flexShrink: 0 }}>ユーザー名</span>
            <input type="text" value={name} onChange={e => setName(e.target.value)} style={{ flex: 1 }} /></label>
            <label className="f-row" style={{ cursor: 'pointer' }}>
              <span style={{ flexShrink: 0 }}>アイコン画像</span>
              <span className="f-v" style={{ overflowWrap: 'anywhere' }}>{file ? file.name : '画像を選ぶ'}</span>
              <ChevronRight size={17} className="f-chev" aria-hidden />
              <input type="file" accept="image/*" aria-label="アイコン画像" onChange={e => setFile(e.target.files?.[0] ?? null)} className="sr-only" />
            </label>
          <button type="button" onClick={saveProfile} className="f-row is-main is-center">プロフィールを保存</button>
        </div>
        {error && <p role="alert" className="f-note" style={{ fontWeight: 600, color: '#C62828' }}>{error}</p>}
        {success && <p role="status" className="f-note" style={{ fontWeight: 600, color: '#1E7B34' }}>{success}</p>}

        <p className="f-h" style={{ marginTop: 32 }}>{t('settings.language')}</p>
        <div className="rr-seg">
          {([{ v: 'ja' as Language, label: t('common.japanese') }, { v: 'en' as Language, label: t('common.english') }]).map(opt => (
            <button key={opt.v} type="button" onClick={() => setLanguage(opt.v)} aria-pressed={language === opt.v}>{opt.label}</button>
          ))}
        </div>
        <p className="f-note">{t('settings.languageNote')}</p>

        <p className="f-h" style={{ marginTop: 32 }}>位置情報の利用</p>
        <div className="rr-seg">
          <button type="button" onClick={() => updateGeoConsent("granted")} aria-pressed={geoConsent === "granted"}>使う</button>
          <button type="button" onClick={() => updateGeoConsent("declined")} aria-pressed={geoConsent === "declined"}>使わない</button>
        </div>
        <p className="f-note">近くの店舗を距離順に表示するために使用します</p>

        <div className="f-group" style={{ marginTop: 32 }}>
          <button type="button" onClick={() => router.push('/home/mypage/password')} className="f-row"><span className="f-l">パスワード変更</span><ChevronRight size={17} className="f-chev" aria-hidden /></button>
          <button type="button" onClick={() => window.open('/privacy', '_blank')} className="f-row"><span className="f-l">{t('common.privacyPolicy')}</span><ChevronRight size={17} className="f-chev" aria-hidden /></button>
        </div>

        {/* アカウント連携ボタン削除済み */}
      </div>
    </main>
  )
}

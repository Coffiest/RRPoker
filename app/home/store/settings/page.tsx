"use client"

import PageHead from "@/components/PageHead"
import AppleSheet from "@/components/AppleSheet"
import TimerBgDefaultSetting from "@/components/TimerBgDefaultSetting"
import PlayerAvatar from "@/components/PlayerAvatar"
import StepButton from "@/components/StepButton"
import Loader from "@/components/Loader"
import PlayerGuideSettings from "@/components/PlayerGuideSettings"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { auth, db } from "@/lib/firebase"
import HomeHeader from "@/components/HomeHeader"
import StoreBottomNav from "@/components/StoreBottomNav"
import { getCommonMenuItems } from "@/components/commonMenuItems"
import { useLanguage, type Language } from "@/lib/i18n"

import {
  addDoc,
  collection,
  deleteField,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  setDoc,
  where,
} from "firebase/firestore"

import { ChevronRight, Search, Trash2 } from "lucide-react"

type StoreInfo = {
  name: string
  chipExpiryMonths?: number
}

type RakeEntry = {
  id: string
  amount: number
  memo?: string
  createdAt?: { seconds?: number }
}

type StampPlayer = {
  uid: string
  name: string
  iconUrl?: string
  stampCount: number
  lastStampAt: Date | null
}

function Toggle({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  // 見た目と手応えは globals.css の .a-switch が持つ。押している間だけ
  // つまみが横に伸び、離すと縮んで収まる。
  return <button type="button" role="switch" aria-label={label} aria-checked={on} onClick={onToggle} className="a-switch" />
}

/** 設定のひと組。見出し・白い組・下の説明(iPhone の設定アプリと同じ並び) */
function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="f-h">{title}</h2>
      <div className="f-group">{children}</div>
      {note && <p className="f-note">{note}</p>}
    </section>
  )
}

/** 名前と入力欄が 1 行 */
function FieldRow({ label, value, onChange, placeholder, type = "text", disabled, children }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; disabled?: boolean; children?: React.ReactNode
}) {
  return (
    <div className="f-row">
      <span style={{ flexShrink: 0 }}>{label}</span>
      <input aria-label={label} type={type} inputMode={type === "number" ? "numeric" : undefined} value={value} disabled={disabled}
        onChange={e => onChange(e.target.value)} placeholder={placeholder} style={{ flex: 1, textAlign: "right", opacity: disabled ? 0.4 : 1 }} />
      {children}
    </div>
  )
}

function ActionRow({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return <button type="button" className="f-row is-main is-center" onClick={onClick} disabled={disabled} style={disabled ? { opacity: 0.4 } : undefined}>{children}</button>
}

function FeedbackText({ text, color }: { text: string; color: "green" | "red" }) {
  return <p role={color === "red" ? "alert" : "status"} className="f-note" style={{ fontWeight: 600, color: color === "green" ? "#1E7B34" : "#C62828" }}>{text}</p>
}

export default function StoreSettingsPage() {
  const router = useRouter()
  const { language, setLanguage, t } = useLanguage()
  const [storeId, setStoreId] = useState<string | null>(null)
  const [store, setStore] = useState<StoreInfo | null>(null)
  const [chipExpiryInput, setChipExpiryInput] = useState("")
  const [chipExpiryError, setChipExpiryError] = useState("")
  const [chipExpirySuccess, setChipExpirySuccess] = useState("")
  const [isChipExpiryModalOpen, setIsChipExpiryModalOpen] = useState(false)
  const [rakeEntries, setRakeEntries] = useState<RakeEntry[]>([])
  const [isRakeModalOpen, setIsRakeModalOpen] = useState(false)
  const [rakeView, setRakeView] = useState<"menu" | "add" | "history">("menu")
  const [rakeAmount, setRakeAmount] = useState("")
  const [rakeMemo, setRakeMemo] = useState("")
  const [rakeError, setRakeError] = useState("")
  const [checkinBonusEnabled, setCheckinBonusEnabled] = useState(false)
  const [couponName, setCouponName] = useState("")
  const [couponError, setCouponError] = useState("")
  const [couponSuccess, setCouponSuccess] = useState("")
  const [isApprovalRequired, setIsApprovalRequired] = useState(true)
  // プレイヤーが自分で退店できるか(既定は ON)。OFF ならホームの「退店する」を出さない
  const [allowPlayerCheckout, setAllowPlayerCheckout] = useState(true)
  const [birthdayCouponEnabled, setBirthdayCouponEnabled] = useState(false)
  const [birthdayCouponName, setBirthdayCouponName] = useState("")
  const [birthdayCouponExpiryValue, setBirthdayCouponExpiryValue] = useState("")
  const [birthdayCouponExpiryUnit, setBirthdayCouponExpiryUnit] = useState<"day" | "month">("day")
  const [birthdayCouponUnlimited, setBirthdayCouponUnlimited] = useState(false)
  const [birthdayCouponSuccess, setBirthdayCouponSuccess] = useState("")
  const [birthdayCouponError, setBirthdayCouponError] = useState("")
  const [noticeMessage, setNoticeMessage] = useState("")
  const [noticeSending, setNoticeSending] = useState(false)
  const [noticeSuccess, setNoticeSuccess] = useState("")
  const [noticeError, setNoticeError] = useState("")
  const [chipUnitLabel, setChipUnitLabel] = useState("")
  const [chipUnitBefore, setChipUnitBefore] = useState(true)
  const [chipUnitSuccess, setChipUnitSuccess] = useState("")
  const [chipUnitError, setChipUnitError] = useState("")
  const [postalCode, setPostalCode] = useState("")
  const [postalCodeError, setPostalCodeError] = useState("")
  const [postalCodeSuccess, setPostalCodeSuccess] = useState("")

  // スタンプ管理
  const [stampModalOpen, setStampModalOpen] = useState(false)
  const [stampPlayers, setStampPlayers] = useState<StampPlayer[]>([])
  const [stampLoading, setStampLoading] = useState(false)
  const [stampSearch, setStampSearch] = useState("")
  const [stampSort, setStampSort] = useState<"recent" | "name" | "count">("recent")
  const [editStampPlayer, setEditStampPlayer] = useState<StampPlayer | null>(null)
  const [editStampCount, setEditStampCount] = useState("")
  const [editSaving, setEditSaving] = useState(false)

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async user => {
      if (!user) return
      const userSnap = await getDoc(doc(db, "users", user.uid))
      const data = userSnap.data()
      const nextStoreId = data?.storeId as string | undefined
      setStoreId(nextStoreId ?? null)
    })
    return () => unsub()
  }, [])

  useEffect(() => {
    const fetchStore = async () => {
      if (!storeId) return
      const snap = await getDoc(doc(db, "stores", storeId))
      const data = snap.data()
      setStore({
        name: data?.name ?? "",
        chipExpiryMonths: data?.chipExpiryMonths,
      })
      setCheckinBonusEnabled(data?.checkinBonusEnabled ?? false)
      setCouponName(data?.checkinBonusCouponName ?? "")
      setIsApprovalRequired(data?.isApprovalRequired ?? true)
      setAllowPlayerCheckout(data?.allowPlayerCheckout !== false)
      setBirthdayCouponEnabled(data?.birthdayCouponEnabled ?? false)
      setBirthdayCouponName(data?.birthdayCouponName ?? "")
      setBirthdayCouponExpiryValue(data?.birthdayCouponExpiryValue?.toString() ?? "")
      setBirthdayCouponExpiryUnit(data?.birthdayCouponExpiryUnit ?? "day")
      setBirthdayCouponUnlimited(data?.birthdayCouponUnlimited ?? false)
      setChipUnitLabel(data?.chipUnitLabel ?? "")
      setChipUnitBefore(data?.chipUnitBefore !== false)
      setPostalCode(data?.postalCode ?? "")
    }
    fetchStore()
  }, [storeId])

  useEffect(() => {
    if (!storeId) return
    const q = query(collection(db, "stores", storeId, "rakeEntries"))
    const unsub = onSnapshot(q, snap => {
      const list: RakeEntry[] = []
      snap.forEach(docSnap => {
        const data = docSnap.data()
        list.push({
          id: docSnap.id,
          amount: typeof data.amount === "number" ? data.amount : 0,
          memo: data.memo,
          createdAt: data.createdAt,
        })
      })
      setRakeEntries(list)
    })
    return () => unsub()
  }, [storeId])

  const rakeTotal = rakeEntries.reduce(
    (sum, entry) => sum + (typeof entry.amount === "number" ? entry.amount : 0),
    0
  )

  const sortedRakeEntries = [...rakeEntries].sort(
    (a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)
  )

  const formatDateTime = (seconds?: number) => {
    if (!seconds) return ""
    const date = new Date(seconds * 1000)
    const pad = (v: number) => v.toString().padStart(2, "0")
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
  }

  const saveChipExpiry = async () => {
    if (!storeId) return
    setChipExpiryError("")
    setChipExpirySuccess("")

    const raw = chipExpiryInput.trim()
    const previousValue = store?.chipExpiryMonths

    if (!raw) {
      await updateDoc(doc(db, "stores", storeId), { chipExpiryMonths: deleteField() })
      setChipExpirySuccess("保存しました")
      setChipExpiryInput("")
      if (previousValue !== undefined) await sendExpiryChangeNotification(storeId, undefined, previousValue)
      setTimeout(() => setChipExpirySuccess(""), 3000)
      return
    }

    const months = Number(raw)
    if (!Number.isInteger(months) || months < 0) {
      setChipExpiryError("0以上の整数で入力してください")
      return
    }

    if (months === 0) {
      await updateDoc(doc(db, "stores", storeId), { chipExpiryMonths: deleteField() })
      setChipExpirySuccess("保存しました")
      setChipExpiryInput("")
      if (previousValue !== undefined && previousValue !== 0) await sendExpiryChangeNotification(storeId, undefined, previousValue)
      setTimeout(() => setChipExpirySuccess(""), 3000)
      return
    }

    await updateDoc(doc(db, "stores", storeId), { chipExpiryMonths: months })
    setChipExpirySuccess("保存しました")
    if (previousValue !== months) await sendExpiryChangeNotification(storeId, months, previousValue)
    setTimeout(() => setChipExpirySuccess(""), 3000)
  }

  const toggleCheckinBonus = async () => {
    if (!storeId) return
    const next = !checkinBonusEnabled
    setCheckinBonusEnabled(next)
    await updateDoc(doc(db, "stores", storeId), { checkinBonusEnabled: next })
  }

  const toggleBirthdayCoupon = async () => {
    if (!storeId) return
    const next = !birthdayCouponEnabled
    setBirthdayCouponEnabled(next)
    await updateDoc(doc(db, "stores", storeId), { birthdayCouponEnabled: next })
  }

  const saveBirthdayCoupon = async () => {
    if (!storeId) return
    if (!birthdayCouponName.trim()) { setBirthdayCouponError("クーポン名を入力してください"); return }
    if (!birthdayCouponUnlimited && !birthdayCouponExpiryValue) { setBirthdayCouponError("有効期限を入力してください"); return }
    setBirthdayCouponError("")
    setBirthdayCouponSuccess("")
    await updateDoc(doc(db, "stores", storeId), {
      birthdayCouponName,
      birthdayCouponExpiryValue: birthdayCouponUnlimited ? null : Number(birthdayCouponExpiryValue),
      birthdayCouponExpiryUnit,
      birthdayCouponUnlimited
    })
    setBirthdayCouponSuccess("保存しました")
    setTimeout(() => setBirthdayCouponSuccess(""), 2000)
  }

  const toggleAllowPlayerCheckout = async () => {
    if (!storeId) return
    const next = !allowPlayerCheckout
    setAllowPlayerCheckout(next)
    await updateDoc(doc(db, "stores", storeId), { allowPlayerCheckout: next })
  }

  const toggleApprovalRequired = async () => {
    if (!storeId) return
    const next = !isApprovalRequired
    setIsApprovalRequired(next)
    await updateDoc(doc(db, "stores", storeId), { isApprovalRequired: next })
    if (!next) {
      const usersSnap = await getDocs(collection(db, "users"))
      for (const userDoc of usersSnap.docs) {
        const data = userDoc.data()
        if (data.pendingStoreId === storeId && data.checkinStatus === "pending") {
          await updateDoc(doc(db, "users", userDoc.id), {
            currentStoreId: storeId, checkinStatus: "approved", pendingStoreId: null
          })
          const balanceRef = doc(db, "users", userDoc.id, "storeBalances", storeId)
          const balanceSnap = await getDoc(balanceRef)
          if (!balanceSnap.exists()) {
            await setDoc(balanceRef, { balance: 0, netGain: 0, createdAt: serverTimestamp() })
          }
        }
      }
    }
  }

  const saveCouponName = async () => {
    if (!storeId) return
    if (!couponName.trim()) { setCouponError("クーポン名を入力してください"); return }
    if (couponName.length > 20) { setCouponError("20文字以内で入力してください"); return }
    setCouponError("")
    setCouponSuccess("")
    await updateDoc(doc(db, "stores", storeId), { checkinBonusCouponName: couponName })
    setCouponSuccess("保存しました")
    setTimeout(() => setCouponSuccess(""), 2000)
  }

  const sendNotice = async () => {
    if (!storeId || !noticeMessage.trim()) { setNoticeError("メッセージを入力してください"); return }
    setNoticeSending(true)
    setNoticeError("")
    try {
      await addDoc(collection(db, "stores", storeId, "notices"), {
        message: noticeMessage.trim(), createdAt: serverTimestamp(),
      })
      setNoticeMessage("")
      setNoticeSuccess("送信しました")
      setTimeout(() => setNoticeSuccess(""), 2500)
    } catch {
      setNoticeError("送信に失敗しました")
    } finally {
      setNoticeSending(false)
    }
  }

  const sendExpiryChangeNotification = async (storeId: string, newValue?: number, _oldValue?: number) => {
    try {
      const storeSnap = await getDoc(doc(db, "stores", storeId))
      const storeName = storeSnap.data()?.name ?? "店舗"
      const message = newValue
        ? `チップの有効期限が${newValue}ヶ月に変更されました`
        : `チップの有効期限が削除されました（期限なし）`
      const playerMessage = newValue
        ? `${storeName}のチップ有効期限が${newValue}ヶ月に変更されました`
        : `${storeName}のチップ有効期限が削除されました（期限なし）`
      const timestamp = serverTimestamp()
      await addDoc(collection(db, "stores", storeId, "notices"), { message, createdAt: timestamp, expiredAt: timestamp })
      const usersSnap = await getDocs(collection(db, "users"))
      const promises: Promise<any>[] = []
      for (const userDoc of usersSnap.docs) {
        const userId = userDoc.id
        const balanceSnap = await getDoc(doc(db, "users", userId, "storeBalances", storeId))
        if (balanceSnap.exists()) {
          const balance = balanceSnap.data()?.balance ?? 0
          if (balance >= 1) {
            promises.push(addDoc(collection(db, "notifications"), {
              userId, storeId, storeName, message: playerMessage,
              type: "chip_expiry_change", createdAt: timestamp, read: false,
            }))
          }
        }
      }
      await Promise.all(promises)
    } catch (error) {
      console.error("Failed to send expiry change notification:", error)
    }
  }

  const savePostalCode = async () => {
    if (!storeId) return
    const code = postalCode.replace(/[^0-9]/g, "")
    if (code.length !== 7) { setPostalCodeError("7桁の郵便番号を入力してください（ハイフンなし）"); return }
    setPostalCodeError("")
    setPostalCodeSuccess("")
    try {
      const res = await fetch(`https://zipcloud.ibsnet.co.jp/api/search?zipcode=${code}`)
      const json = await res.json()
      if (!json.results?.[0]) { setPostalCodeError("郵便番号が見つかりませんでした"); return }
      const { latitude, longitude } = json.results[0]
      await updateDoc(doc(db, "stores", storeId), {
        postalCode: code,
        lat: parseFloat(latitude),
        lng: parseFloat(longitude),
      })
      setPostalCodeSuccess("保存しました")
      setTimeout(() => setPostalCodeSuccess(""), 3000)
    } catch {
      setPostalCodeError("保存に失敗しました")
    }
  }

  const loadStampPlayers = async () => {
    if (!storeId) return
    setStampLoading(true)
    try {
      const usersSnap = await getDocs(
        query(collection(db, "users"), where("joinedStores", "array-contains", storeId))
      )
      const players: StampPlayer[] = []
      await Promise.all(usersSnap.docs.map(async userDoc => {
        const userData = userDoc.data()
        const stampSnap = await getDoc(doc(db, "users", userDoc.id, "storeStamp", storeId))
        const stampData = stampSnap.data()
        players.push({
          uid: userDoc.id,
          name: userData.name ?? userDoc.id,
          iconUrl: userData.iconUrl,
          stampCount: stampData?.stampCount ?? 0,
          lastStampAt: stampData?.lastStampAt?.toDate?.() ?? null,
        })
      }))
      setStampPlayers(players)
    } finally {
      setStampLoading(false)
    }
  }

  const saveStampCount = async () => {
    if (!storeId || !editStampPlayer) return
    const count = parseInt(editStampCount, 10)
    if (isNaN(count) || count < 0) return
    setEditSaving(true)
    try {
      const stampRef = doc(db, "users", editStampPlayer.uid, "storeStamp", storeId)
      await setDoc(stampRef, { stampCount: count }, { merge: true })
      setStampPlayers(prev =>
        prev.map(p => p.uid === editStampPlayer.uid ? { ...p, stampCount: count } : p)
      )
      setEditStampPlayer(null)
    } finally {
      setEditSaving(false)
    }
  }

  const filteredStampPlayers = useMemo(() => {
    let list = stampPlayers.filter(p =>
      !stampSearch.trim() || p.name.toLowerCase().includes(stampSearch.toLowerCase())
    )
    if (stampSort === "recent") {
      list = [...list].sort((a, b) => (b.lastStampAt?.getTime() ?? 0) - (a.lastStampAt?.getTime() ?? 0))
    } else if (stampSort === "name") {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name, "ja"))
    } else {
      list = [...list].sort((a, b) => b.stampCount - a.stampCount)
    }
    return list
  }, [stampPlayers, stampSearch, stampSort])

  const saveChipUnit = async () => {
    if (!storeId) return
    setChipUnitError("")
    setChipUnitSuccess("")
    try {
      await updateDoc(doc(db, "stores", storeId), {
        chipUnitLabel: chipUnitLabel.trim(),
        chipUnitBefore,
      })
      setChipUnitSuccess("保存しました")
      setTimeout(() => setChipUnitSuccess(""), 3000)
    } catch {
      setChipUnitError("保存に失敗しました")
    }
  }

  return (
    <main className="min-h-screen pb-28" style={{ background: "transparent" }}>
      <HomeHeader
        homePath="/home/store"
        myPagePath="/home/store/mypage"
        variant="store"
        menuItems={getCommonMenuItems(router, "store")}
      />

      <div className="pc-wide page-w gutter mx-auto">
        <PageHead title="設定" onBack={() => router.push("/home/store")} />

        <div className="pc-cols2" style={{ display: "grid", gap: 12 }}>

          {/* ── 表示言語 ── */}
          <section>
            <h2 className="f-h">{t('settings.language')}</h2>
            <div className="rr-seg">
              {([{ v: 'ja' as Language, label: t('common.japanese') }, { v: 'en' as Language, label: t('common.english') }]).map(opt => (
                <button key={opt.v} type="button" onClick={() => setLanguage(opt.v)} aria-pressed={language === opt.v}>{opt.label}</button>
              ))}
            </div>
            <p className="f-note">{t('settings.languageNote')}</p>
          </section>

          {/* ── 入退店 ── */}
          <Section title="入店と退店" note="入店の承認をオフにすると、すぐ入店になります。退店をオフにすると、プレイヤーのホームに「退店する」を出しません">
            <div className="f-row"><span className="f-l">入店に承認を必要にする</span><Toggle on={isApprovalRequired} onToggle={toggleApprovalRequired} label="入店の承認" /></div>
            <div className="f-row"><span className="f-l">退店を許可する</span><Toggle on={allowPlayerCheckout} onToggle={toggleAllowPlayerCheckout} label="退店の許可" /></div>
          </Section>

          {/* ── 入店ボーナス ── */}
          <div>
            <Section title="入店ボーナス" note="入店時にスタンプを付与し、一定数でクーポンを配布します">
              <div className="f-row"><span className="f-l">入店ボーナス</span><Toggle on={checkinBonusEnabled} onToggle={toggleCheckinBonus} label="入店ボーナス" /></div>
              {checkinBonusEnabled && (<>
                <FieldRow label="クーポン名" value={couponName} onChange={setCouponName} placeholder="例：入店無料クーポン" />
                <button type="button" className="f-row" onClick={() => {
                  setStampSearch("")
                  setStampSort("recent")
                  setStampModalOpen(true)
                  void loadStampPlayers()
                }}><span className="f-l">スタンプ数を管理</span><ChevronRight size={17} className="f-chev" aria-hidden /></button>
                <ActionRow onClick={saveCouponName}>保存する</ActionRow>
              </>)}
            </Section>
            {couponError && <FeedbackText text={couponError} color="red" />}
            {couponSuccess && <FeedbackText text={couponSuccess} color="green" />}
          </div>

          {/* ── 誕生日クーポン ── */}
          <div>
            <Section title="誕生日クーポン" note="誕生日にクーポンを自動配布">
              <div className="f-row"><span className="f-l">誕生日クーポン</span><Toggle on={birthdayCouponEnabled} onToggle={toggleBirthdayCoupon} label="誕生日クーポン" /></div>
              {birthdayCouponEnabled && (<>
                <FieldRow label="クーポン名" value={birthdayCouponName} onChange={setBirthdayCouponName} placeholder="クーポン名" />
                <div className="f-row"><span className="f-l">無期限</span><Toggle on={birthdayCouponUnlimited} onToggle={() => setBirthdayCouponUnlimited(!birthdayCouponUnlimited)} label="無期限" /></div>
                {!birthdayCouponUnlimited && (
                  <FieldRow label="有効期限" type="number" value={birthdayCouponExpiryValue} onChange={setBirthdayCouponExpiryValue} placeholder="7">
                    <select aria-label="有効期限の単位" value={birthdayCouponExpiryUnit} onChange={e => setBirthdayCouponExpiryUnit(e.target.value as any)}>
                      <option value="day">日</option>
                      <option value="month">ヶ月</option>
                    </select>
                  </FieldRow>
                )}
                <ActionRow onClick={saveBirthdayCoupon}>保存する</ActionRow>
              </>)}
            </Section>
            {birthdayCouponError && <FeedbackText text={birthdayCouponError} color="red" />}
            {birthdayCouponSuccess && <FeedbackText text={birthdayCouponSuccess} color="green" />}
          </div>

          {/* ── お知らせ配信 ── */}
          <div>
            <Section title="お知らせ配信" note="お気に入り登録しているプレイヤーに通知が届きます">
              <div className="f-row is-stack" style={{ padding: '4px 16px' }}>
                <textarea aria-label="お知らせの本文" value={noticeMessage} onChange={e => setNoticeMessage(e.target.value)} placeholder="メッセージを入力..." rows={3} style={{ resize: 'none' }} />
              </div>
              <ActionRow onClick={sendNotice} disabled={noticeSending}>{noticeSending ? "送信中..." : "送信する"}</ActionRow>
            </Section>
            {noticeError && <FeedbackText text={noticeError} color="red" />}
            {noticeSuccess && <FeedbackText text={noticeSuccess} color="green" />}
          </div>

          {/* ── 店内通貨単位 ── */}
          <div>
            <Section title="店内通貨の単位" note="全画面でチップ量の横に表示されます">
              <FieldRow label="単位" value={chipUnitLabel} onChange={setChipUnitLabel} placeholder="例: $、pt.、chips" />
              <div style={{ padding: '4px 16px 12px' }}>
                <div className="rr-seg" role="group" aria-label="単位の位置">
                  {([{ v: true, label: "前（例: $500）" }, { v: false, label: "後（例: 500pt.）" }] as const).map(opt => (
                    <button key={String(opt.v)} type="button" onClick={() => setChipUnitBefore(opt.v)} aria-pressed={chipUnitBefore === opt.v}>{opt.label}</button>
                  ))}
                </div>
              </div>
              <div className="f-row"><span className="f-l">プレビュー</span>
                <span className="tech-num" style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>{chipUnitLabel ? chipUnitBefore ? `${chipUnitLabel}500` : `500${chipUnitLabel}` : "500"}</span>
              </div>
              <ActionRow onClick={saveChipUnit}>保存する</ActionRow>
            </Section>
            {chipUnitError && <FeedbackText text={chipUnitError} color="red" />}
            {chipUnitSuccess && <FeedbackText text={chipUnitSuccess} color="green" />}
          </div>

          {/* ── チップの期限・レーキ ── */}
          <Section title="チップとレーキ">
            <button type="button" className="f-row" onClick={() => {
              setChipExpiryError("")
              setChipExpirySuccess("")
              setChipExpiryInput(store?.chipExpiryMonths?.toString() ?? "")
              setIsChipExpiryModalOpen(true)
            }}>
              <span className="f-l">チップの有効期限</span>
              <span className="f-v">{store?.chipExpiryMonths ? `${store.chipExpiryMonths}ヶ月` : "期限なし"}</span>
              <ChevronRight size={17} className="f-chev" aria-hidden />
            </button>
            <button type="button" className="f-row" onClick={() => { setRakeView("menu"); setRakeError(""); setIsRakeModalOpen(true) }}>
              <span className="f-l">レーキを記録する</span><ChevronRight size={17} className="f-chev" aria-hidden />
            </button>
          </Section>

          {/* ── 店舗の場所 ── */}
          <div>
            <Section title="店舗の場所" note="プレイヤーのスケジュール画面で近い順に表示するために使用します">
              <FieldRow label="郵便番号" value={postalCode} onChange={v => { setPostalCode(v); setPostalCodeError(""); setPostalCodeSuccess("") }} placeholder="例: 1500001" />
              <ActionRow onClick={savePostalCode}>保存する</ActionRow>
            </Section>
            {postalCodeError && <FeedbackText text={postalCodeError} color="red" />}
            {postalCodeSuccess && <FeedbackText text={postalCodeSuccess} color="green" />}
          </div>

          {/* ── プレイヤーズガイド(components/PlayerGuideSettings.tsx) ── */}
          {storeId && (
            <Section title="プレイヤーズガイド" note="オンにすると、入店中のプレイヤーのホームに「プレイヤーズガイドはこちら」を出します。PDF・画像を最大 5 つ">
              <PlayerGuideSettings storeId={storeId} />
            </Section>
          )}

          {/* ── タイマーの背景(デフォルト)。背景を選んでいない大会はこれで始まる ── */}
          {storeId && (
            <Section title="タイマーの背景" note="大会ごとに選んでいないときの背景です。店舗ホームのタイマーのペイントボタンから大会ごとに変えられます">
              <div style={{ padding: 16 }}><TimerBgDefaultSetting storeId={storeId} /></div>
            </Section>
          )}

          {/* ── プライバシー ── */}
          <Section title="このアプリ">
            <button type="button" className="f-row" onClick={() => window.open('/privacy', '_blank')}>
              <span className="f-l">{t('common.privacyPolicy')}</span><ChevronRight size={17} className="f-chev" aria-hidden />
            </button>
          </Section>

        </div>
      </div>

      {/* ── チップ有効期限 ── */}
      <AppleSheet open={isChipExpiryModalOpen} onClose={() => setIsChipExpiryModalOpen(false)} zIndex={120} title="チップの有効期限" confirm={{ onClick: saveChipExpiry, label: "保存する" }}>
        <div className="f-group">
          <FieldRow label="有効期限" type="number" value={chipExpiryInput} onChange={setChipExpiryInput} placeholder="0"><span style={{ color: 'var(--label2)' }}>ヶ月</span></FieldRow>
        </div>
        <p className="f-note">0 にすると期限なし</p>
        {chipExpiryError && <FeedbackText text={chipExpiryError} color="red" />}
        {chipExpirySuccess && <FeedbackText text={`${chipExpirySuccess}。通知を送信しました`} color="green" />}
      </AppleSheet>

      {/* ── レーキ ── */}
      <AppleSheet open={isRakeModalOpen} onClose={() => setIsRakeModalOpen(false)} zIndex={120}
        onBack={rakeView === "menu" ? undefined : () => setRakeView("menu")}
        title={rakeView === "add" ? "レーキを追加" : rakeView === "history" ? "レーキ履歴" : "レーキ管理"}>
        {rakeView !== "add" && (
          <div style={{ padding: '4px 0 20px', textAlign: 'center' }}>
            <p style={{ fontSize: 13, color: 'var(--label2)' }}>レーキ総数</p>
            <p className="tech-num" style={{ fontSize: 44, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.2, color: 'var(--label)' }}>{rakeTotal.toLocaleString()}</p>
          </div>
        )}
        {rakeView === "menu" && (
          <div className="f-group">
            <button type="button" className="f-row" onClick={() => setRakeView("add")}><span className="f-l">レーキを追加する</span><ChevronRight size={17} className="f-chev" aria-hidden /></button>
            <button type="button" className="f-row" onClick={() => setRakeView("history")}><span className="f-l">レーキ履歴を見る</span><ChevronRight size={17} className="f-chev" aria-hidden /></button>
          </div>
        )}
        {rakeView === "add" && (<>
          <div className="f-group">
            <FieldRow label="レーキ額" type="number" value={rakeAmount} onChange={setRakeAmount} placeholder="0" />
            <div className="f-row is-stack" style={{ padding: '4px 16px' }}>
              <textarea aria-label="メモ" value={rakeMemo} onChange={e => setRakeMemo(e.target.value)} placeholder="メモ（任意）" rows={3} style={{ resize: 'none' }} />
            </div>
          </div>
          <button type="button" className="a-cap is-main" style={{ width: '100%', marginTop: 20 }} onClick={async () => {
            if (!storeId) return
            const amount = Number(rakeAmount)
            if (!amount || amount < 1) { setRakeError("金額は1以上で入力してください"); return }
            setRakeError("")
            try {
              await addDoc(collection(db, "stores", storeId, "rakeEntries"), {
                amount, memo: rakeMemo.trim() || null, createdAt: serverTimestamp(),
              })
              setRakeAmount("")
              setRakeMemo("")
              setRakeView("menu")
            } catch (error) {
              console.error("Failed to add rake entry:", error)
              setRakeError("記録に失敗しました。権限を確認してください")
            }
          }}>記録する</button>
        </>)}
        {rakeView === "history" && (sortedRakeEntries.length === 0 ? <p className="f-empty term-comment">履歴がありません</p> : (
          <div className="f-group">
            {sortedRakeEntries.map(entry => (
              <div key={entry.id} className="f-row" style={{ paddingRight: 4 }}>
                <span className="f-l">{entry.memo || 'レーキ'}<small className="tech-num">{formatDateTime(entry.createdAt?.seconds)}</small></span>
                <span className="tech-num" style={{ fontWeight: 700 }}>+{entry.amount.toLocaleString()}</span>
                <button type="button" aria-label="削除" className="a-txt" style={{ width: 44, color: '#C62828' }} onClick={async () => {
                  if (!storeId) return
                  try {
                    await deleteDoc(doc(db, "stores", storeId, "rakeEntries", entry.id))
                  } catch (error) {
                    console.error("Failed to delete rake entry:", error)
                    setRakeError("削除に失敗しました。権限を確認してください")
                  }
                }}><Trash2 size={18} strokeWidth={2} aria-hidden style={{ margin: '0 auto' }} /></button>
              </div>
            ))}
          </div>
        ))}
        {rakeError && <FeedbackText text={rakeError} color="red" />}
      </AppleSheet>

      {/* ── スタンプ管理 ── */}
      <AppleSheet open={stampModalOpen} onClose={() => setStampModalOpen(false)} zIndex={120} maxHeightVh={92} title="スタンプ管理"
        pinned={<>
          <label className="f-search">
            <Search size={18} strokeWidth={2} aria-hidden />
            <input aria-label="名前で検索" type="search" value={stampSearch} onChange={e => setStampSearch(e.target.value)} placeholder="名前で検索" />
          </label>
          <div className="rr-seg" style={{ marginTop: 8 }}>
            {([
              { key: "recent", label: "最近入店" },
              { key: "name",   label: "名前順" },
              { key: "count",  label: "スタンプ数" },
            ] as const).map(opt => (
              <button key={opt.key} type="button" onClick={() => setStampSort(opt.key)} aria-pressed={stampSort === opt.key}>{opt.label}</button>
            ))}
          </div>
        </>}>
        {stampLoading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: "40px 0" }}><Loader /></div>
        ) : filteredStampPlayers.length === 0 ? (
          <p className="f-empty">{stampSearch ? "該当するプレイヤーがいません" : "入店したことのあるプレイヤーがいません"}</p>
        ) : (
          <div className="f-group">
            {filteredStampPlayers.map(player => (
              <button key={player.uid} type="button" className="f-row has-ico" onClick={() => { setEditStampPlayer(player); setEditStampCount(String(player.stampCount)) }}>
                <PlayerAvatar src={player.iconUrl} size={36} />
                <span className="f-l">{player.name}{player.lastStampAt && <small>最終入店 {player.lastStampAt.toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}</small>}</span>
                <span className="f-v"><b className="tech-num" style={{ fontSize: 17, color: 'var(--label)' }}>{player.stampCount}</b> 個</span>
                <ChevronRight size={17} className="f-chev" aria-hidden />
              </button>
            ))}
          </div>
        )}
      </AppleSheet>

      {/* ── スタンプ数の変更 ── */}
      <AppleSheet open={!!editStampPlayer} onClose={() => setEditStampPlayer(null)} zIndex={130} title={editStampPlayer?.name ?? ''} subtitle="スタンプ数を変更"
        confirm={{ onClick: saveStampCount, busy: editSaving, label: "保存する" }}>
        <div className="flex items-center justify-center gap-4" style={{ padding: '16px 0 24px' }}>
          <StepButton kind="minus" label="スタンプを減らす" size={48} onClick={() => setEditStampCount(v => String(Math.max(0, parseInt(v || "0", 10) - 1)))} />
          <input type="number" aria-label="スタンプ数" inputMode="numeric" value={editStampCount} onChange={e => setEditStampCount(e.target.value)} min={0} className="rr-input-plain tech-num"
            style={{ width: 140, border: 'none', outline: 'none', background: 'none', textAlign: 'center', fontSize: 64, fontWeight: 700, letterSpacing: '-0.05em', lineHeight: 1.2, color: 'var(--label)', caretColor: '#F2A900' }} />
          <StepButton kind="plus" label="スタンプを増やす" size={48} onClick={() => setEditStampCount(v => String(parseInt(v || "0", 10) + 1))} />
        </div>
      </AppleSheet>

      {/* ── Bottom Nav ── */}
      <StoreBottomNav />
    </main>
  )
}

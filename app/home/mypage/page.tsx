"use client"

import Loader from "@/components/Loader"
import { Clock, MapPin, Spade, Users } from 'lucide-react'
import PlayerAvatar from "@/components/PlayerAvatar"
import { useDragToClose } from "@/lib/useDragToClose"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { signOut } from "firebase/auth"
import { auth, db } from "@/lib/firebase"
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore"
import { resizeImageToDataUrl } from "@/lib/image"
import AffiliationPicker, { type Affiliation } from "@/components/AffiliationPicker"
import {
  FiUser,
  FiEdit2,
  FiCopy,
  FiCheck,
  FiX,
  FiLock,
  FiLogOut,
  FiAlertCircle,
  FiShare2,
  FiChevronRight,
  FiCamera,
} from "react-icons/fi"
import HomeHeader from "@/components/HomeHeader"
import TechBackdrop from "@/components/TechBackdrop"
import PlayerBottomNav from "@/components/PlayerBottomNav"
import { getCommonMenuItems } from "@/components/commonMenuItems"
import { useSearchParams } from "next/navigation"
import TutorialOverlay, { type TutorialStep } from "@/components/TutorialOverlay"
import HandHistoryModal from "@/app/home/HandHistoryModal"


type UserProfile = {
  name?: string
  iconUrl?: string
  playerId?: string
  rrRating?: number
  birthday?: string
  region?: string
  favoriteHand?: string
  pokerHistory?: string
  affiliation?: string
  affiliationStoreId?: string | null
  affiliationIconUrl?: string | null
  joinedStores?: string[]
}

// ── Canvas helpers ────────────────────────────────────────────

function roundRectCanvas(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

async function generateProfileCard(opts: {
  name: string
  playerId: string
  iconUrl?: string
  rrRating: number
  region?: string
  favoriteHand?: string
  pokerHistory?: string
  plays: number
  itmRate: number
  roi: number
  todayTournamentName?: string | null
}): Promise<Blob> {
  const W = 375, H = 640
  const canvas = document.createElement('canvas')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = W * dpr
  canvas.height = H * dpr
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  const FONT = '-apple-system, BlinkMacSystemFont, "Hiragino Kaku Gothic ProN", sans-serif'

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#1A1A1C')
  bg.addColorStop(1, '#242426')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Decorative circles
  ctx.fillStyle = 'rgba(242, 169, 0,0.04)'
  ctx.beginPath(); ctx.arc(-30, -30, 150, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(W + 30, H * 0.7, 120, 0, Math.PI * 2); ctx.fill()

  // Gold top bar
  const goldGrad = ctx.createLinearGradient(0, 0, W, 0)
  goldGrad.addColorStop(0, '#F2A900')
  goldGrad.addColorStop(1, '#F2A900')
  ctx.fillStyle = goldGrad
  ctx.fillRect(0, 0, W, 5)

  // App branding
  ctx.font = `600 12px ${FONT}`
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.textAlign = 'right'
  ctx.fillText('RR Poker', W - 18, 30)

  // Avatar ring
  const CX = W / 2, CY = 108, R = 46
  const ringGrad = ctx.createLinearGradient(CX - R, CY - R, CX + R, CY + R)
  ringGrad.addColorStop(0, '#F2A900'); ringGrad.addColorStop(1, '#F2A900')
  ctx.strokeStyle = ringGrad; ctx.lineWidth = 3
  ctx.beginPath(); ctx.arc(CX, CY, R + 3, 0, Math.PI * 2); ctx.stroke()

  if (opts.iconUrl) {
    try {
      const img = new Image()
      await new Promise<void>((res, rej) => {
        img.onload = () => res()
        img.onerror = () => rej(new Error('img'))
        img.src = opts.iconUrl!
      })
      ctx.save()
      ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.clip()
      ctx.drawImage(img, CX - R, CY - R, R * 2, R * 2)
      ctx.restore()
    } catch {
      ctx.fillStyle = '#3C3C43'
      ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill()
    }
  } else {
    ctx.fillStyle = '#3C3C43'
    ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill()
  }

  // Name
  ctx.font = `700 23px ${FONT}`; ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'
  ctx.fillText(opts.name || 'Player', W / 2, 178)

  // Player ID
  ctx.font = `500 12px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.fillText(opts.playerId || '', W / 2, 197)

  // Divider
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(24, 212); ctx.lineTo(W - 24, 212); ctx.stroke()

  // Profile info badges
  const badges: Array<[string, string, string]> = [
    ['地域', opts.region || '未設定', 'AREA'],
    ['好きなハンド', opts.favoriteHand || '未設定', 'HAND'],
    ['ポーカー歴', opts.pokerHistory || '未設定', 'CAREER'],
  ]
  const bW = (W - 56) / 3
  badges.forEach(([label, value, icon], i) => {
    const bx = 20 + i * (bW + 8)
    const bY = 220
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    roundRectCanvas(ctx, bx, bY, bW, 60, 12); ctx.fill()
    // 絵文字は使わない(デザインルール)。等幅の英字ラベルを金で置く
    ctx.font = `700 9px ${FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = '#F2A900'
    ctx.fillText(icon, bx + bW / 2, bY + 21)
    ctx.font = `600 10px ${FONT}`; ctx.fillStyle = '#FFFFFF'
    let v = value
    if (ctx.measureText(v).width > bW - 8) {
      while (v.length > 0 && ctx.measureText(v + '..').width > bW - 8) v = v.slice(0, -1)
      v += '..'
    }
    ctx.fillText(v, bx + bW / 2, bY + 40)
    ctx.font = `400 9px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.fillText(label, bx + bW / 2, bY + 54)
  })

  // Divider
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(24, 294); ctx.lineTo(W - 24, 294); ctx.stroke()

  // RR Rating
  ctx.font = `600 11px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.textAlign = 'center'
  ctx.fillText('トナメ偏差値', W / 2, 315)
  const ratingGrad = ctx.createLinearGradient(0, 320, 0, 395)
  ratingGrad.addColorStop(0, '#F2A900'); ratingGrad.addColorStop(1, '#F2A900')
  ctx.fillStyle = ratingGrad
  ctx.font = `800 68px ${FONT}`
  ctx.fillText(opts.rrRating.toFixed(1), W / 2, 395)

  // Stats box
  const statsY = 436
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  roundRectCanvas(ctx, 20, statsY - 24, W - 40, 60, 16); ctx.fill()
  const statsItems = [
    { label: '参加数', value: String(opts.plays) },
    { label: 'ITM率', value: opts.plays > 0 ? `${Math.round(opts.itmRate)}%` : '-' },
    { label: 'ROI', value: opts.plays > 0 ? `${opts.roi >= 0 ? '+' : ''}${Math.round(opts.roi)}%` : '-' },
  ]
  statsItems.forEach((s, i) => {
    const sx = W / 6 + i * (W / 3)
    ctx.font = `700 18px ${FONT}`; ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'
    ctx.fillText(s.value, sx, statsY + 4)
    ctx.font = `400 10px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.45)'
    ctx.fillText(s.label, sx, statsY + 20)
  })

  // Divider after stats
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(24, statsY + 48); ctx.lineTo(W - 24, statsY + 48); ctx.stroke()

  if (opts.todayTournamentName) {
    ctx.font = `500 10px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.textAlign = 'center'
    ctx.fillText('今日参加したトナメ', W / 2, statsY + 68)
    ctx.font = `600 13px ${FONT}`; ctx.fillStyle = '#F2A900'
    ctx.fillText(opts.todayTournamentName, W / 2, statsY + 88)
    ctx.font = `400 10px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.22)'
    ctx.fillText('RR Poker でポーカーライフをシェア', W / 2, H - 18)
  } else {
    ctx.font = `500 11px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.textAlign = 'center'
    ctx.fillText('RR Poker でポーカーライフをシェア', W / 2, statsY + 72)
  }

  // Gold bottom bar
  ctx.fillStyle = goldGrad
  ctx.fillRect(0, H - 5, W, 5)

  return new Promise<Blob>(res => canvas.toBlob(b => res(b!), 'image/png'))
}

// ─────────────────────────────────────────────────────────────

export default function MyPage() {
  // 下から出る画面を指で下に引いて閉じられるように(見た目は元のまま)
  const extSheetDrag = useDragToClose(() => setIsEditingExtProfile(false))
  const delSheetDrag = useDragToClose(() => setShowDeleteConfirm(false))
  const router = useRouter()
  const searchParams = useSearchParams()
  const shouldDelete = searchParams.get("delete")
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [profile, setProfile] = useState<UserProfile>({})
  const [email, setEmail] = useState("")
  const [draftName, setDraftName] = useState("")
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [isEditingName, setIsEditingName] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [savingName, setSavingName] = useState(false)
  const [savingIcon, setSavingIcon] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [copySuccess, setCopySuccess] = useState(false)
  const [birthday, setBirthday] = useState("")
  const [uid, setUid] = useState<string | null>(null)

  // Extended profile
  const [draftRegion, setDraftRegion] = useState("")
  const [draftFavoriteHand, setDraftFavoriteHand] = useState("")
  const [draftPokerHistory, setDraftPokerHistory] = useState("")
  const [draftAffiliation, setDraftAffiliation] = useState<Affiliation>({ affiliation: "", affiliationStoreId: null, affiliationIconUrl: null })
  const [isEditingExtProfile, setIsEditingExtProfile] = useState(false)
  const [savingExtProfile, setSavingExtProfile] = useState(false)
  const [sharingProfile, setSharingProfile] = useState(false)
  const [tourStats, setTourStats] = useState({ plays: 0, itmRate: 0, roi: 0, todayName: null as string | null })
  const [showInStore, setShowInStore] = useState(true)
  const [showMypageTutorial, setShowMypageTutorial] = useState(false)

  const MAX_ICON_SIZE = 5 * 1024 * 1024
  const MAX_ICON_EDGE = 200
  const ICON_QUALITY = 0.7
  const MAX_DATA_URL_LENGTH = 900000

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async user => {
      if (!user) return
      setUid(user.uid)
      const snap = await getDoc(doc(db, "users", user.uid))
      const data = snap.data() ?? {}
      setProfile(data)
      setDraftName(data.name ?? "")
      setDraftRegion(data.region ?? "")
      setDraftFavoriteHand(data.favoriteHand ?? "")
      setDraftPokerHistory(data.pokerHistory ?? "")
      setEmail(user.email ?? "")
      setShowInStore(data.showInStore !== false)
      if (!data.tutorialsDone?.mypage) {
        setTimeout(() => setShowMypageTutorial(true), 700)
      }
    })
    return () => unsub()
  }, [])

  const markMypageTutorialDone = async () => {
    setShowMypageTutorial(false)
    const user = auth.currentUser
    if (!user) return
    try { await updateDoc(doc(db, 'users', user.uid), { 'tutorialsDone.mypage': true }) } catch {}
  }

  useEffect(() => {
    if (shouldDelete === "1") deleteAccount()
  }, [shouldDelete])

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    if (!uid) return
    getDocs(collection(db, "users", uid, "tournamentHistory")).then(snap => {
      const list = snap.docs.map(d => d.data())
      const plays = list.length
      const itm = list.filter(h => h.rank && h.rank !== "-").length
      let totalBuyin = 0, totalPrize = 0
      list.forEach(item => {
        totalBuyin += (item.entryCount ?? 0) * (item.entryFee ?? 0)
                    + (item.reentryCount ?? 0) * (item.reentryFee ?? 0)
                    + (item.addonCount ?? 0) * (item.addonFee ?? 0)
        totalPrize += item.prize ?? 0
      })
      const itmRate = plays > 0 ? (itm / plays * 100) : 0
      const roi = totalBuyin > 0 ? ((totalPrize - totalBuyin) / totalBuyin * 100) : 0
      const todayStr = new Date().toISOString().slice(0, 10)
      const todayItem = list.find(item => {
        if (!item.startedAt?.seconds) return false
        return new Date(item.startedAt.seconds * 1000).toISOString().slice(0, 10) === todayStr
      })
      setTourStats({ plays, itmRate, roi, todayName: todayItem?.tournamentName ?? null })
    })
  }, [uid])

  const saveBirthday = async () => {
    const user = auth.currentUser
    if (!user || !birthday) return
    await setDoc(doc(db, "users", user.uid), { birthday }, { merge: true })
    setProfile(prev => ({ ...prev, birthday }))
  }

  const openIconPicker = () => { setError(""); setSuccess(""); fileInputRef.current?.click() }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] ?? null
    event.target.value = ""
    if (!nextFile) return
    if (nextFile.size > MAX_ICON_SIZE) { setError("画像サイズが大きすぎます（5MBまで）"); return }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    void uploadIcon(nextFile)
  }

  const uploadIcon = async (nextFile: File) => {
    const user = auth.currentUser
    if (!user || savingIcon) return
    setError(""); setSuccess(""); setSavingIcon(true)
    try {
      const dataUrl = await resizeImageToDataUrl(nextFile, MAX_ICON_EDGE, ICON_QUALITY)
      if (dataUrl.length > MAX_DATA_URL_LENGTH) throw new Error("画像サイズが大きすぎます（小さめの画像を選択してください）")
      setPreviewUrl(dataUrl)
      await setDoc(doc(db, "users", user.uid), { iconUrl: dataUrl }, { merge: true })
      setProfile(prev => ({ ...prev, iconUrl: dataUrl }))
      setSuccess("アイコンを更新しました")
    } catch (e: any) { setError(e.message || "アイコンの更新に失敗しました") }
    finally { setSavingIcon(false) }
  }

  const saveName = async () => {
    const user = auth.currentUser
    if (!user) return
    if (!draftName.trim()) { setError("ユーザー名を入力してください"); return }
    setError(""); setSuccess(""); setSavingName(true)
    try {
      await setDoc(doc(db, "users", user.uid), { name: draftName.trim() }, { merge: true })
      setProfile(prev => ({ ...prev, name: draftName.trim() }))
      setSuccess("保存しました")
      setIsEditingName(false)
    } catch (e: any) { setError(e.message) }
    finally { setSavingName(false) }
  }

  const saveExtProfile = async () => {
    const user = auth.currentUser
    if (!user) return
    setSavingExtProfile(true)
    try {
      await setDoc(doc(db, "users", user.uid), {
        region: draftRegion.trim(),
        favoriteHand: draftFavoriteHand.trim(),
        pokerHistory: draftPokerHistory,
        affiliation: draftAffiliation.affiliation.trim(),
        affiliationStoreId: draftAffiliation.affiliationStoreId,
        affiliationIconUrl: draftAffiliation.affiliationIconUrl,
      }, { merge: true })
      setProfile(prev => ({ ...prev, region: draftRegion.trim(), favoriteHand: draftFavoriteHand.trim(), pokerHistory: draftPokerHistory, affiliation: draftAffiliation.affiliation.trim(), affiliationStoreId: draftAffiliation.affiliationStoreId, affiliationIconUrl: draftAffiliation.affiliationIconUrl }))
      setSuccess("保存しました")
      setIsEditingExtProfile(false)
    } catch (e: any) { setError(e.message) }
    finally { setSavingExtProfile(false) }
  }

  const shareProfileCard = async () => {
    setSharingProfile(true)
    try {
      const blob = await generateProfileCard({
        name: profile.name ?? "",
        playerId: profile.playerId ?? "",
        iconUrl: profile.iconUrl,
        rrRating: profile.rrRating ?? 0,
        region: profile.region,
        favoriteHand: profile.favoriteHand,
        pokerHistory: profile.pokerHistory,
        plays: tourStats.plays,
        itmRate: tourStats.itmRate,
        roi: tourStats.roi,
        todayTournamentName: tourStats.todayName,
      })
      const file = new File([blob], 'rrpoker-profile.png', { type: 'image/png' })
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${profile.name ?? 'Player'} のポーカープロフィール`, text: '#RRPoker' })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a'); a.href = url; a.download = 'rrpoker-profile.png'; a.click()
        URL.revokeObjectURL(url)
      }
    } catch {}
    finally { setSharingProfile(false) }
  }

  const logout = async () => { await signOut(auth); router.replace("/login") }

  const copyPlayerId = async () => {
    if (!profile.playerId) return
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(profile.playerId)
      } else {
        const ta = document.createElement("textarea")
        ta.value = profile.playerId; ta.style.position = "fixed"; ta.style.opacity = "0"
        document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta)
      }
      setCopySuccess(true); setTimeout(() => setCopySuccess(false), 2000)
    } catch { setError("コピーに失敗しました"); setTimeout(() => setError(""), 2000) }
  }

  const deleteAccount = async () => {
    const user = auth.currentUser
    if (!user) { setError("ユーザーが見つかりません"); return }
    try {
      await user.delete()
      router.replace("/")
    } catch (e: any) {
      if (e.code === "auth/requires-recent-login") { router.replace("/login?redirect=delete"); return }
      setError(e.message || "アカウント削除に失敗しました")
    }
  }

  return (
    <>
    <>
    {/* 下地(方眼 + 金のにじみ)。ログイン画面と同じものを敷く。 */}
    <main style={{ minHeight: '100dvh', background: "transparent", position: 'relative', zIndex: 1, paddingBottom: 120 }}>
      <style>{`
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes sheetUp {
          from { transform: translateY(100%); opacity: 0; }
          to   { transform: translateY(0); opacity: 1; }
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        /* カードは上から順に立ち上げる。--tech-reveal-delay で1枚ずつずらす。 */
        .mp-animate { animation: techReveal .5s cubic-bezier(.22,1,.36,1) both; animation-delay: var(--tech-reveal-delay, 0s); }
        @media (prefers-reduced-motion: reduce) { .mp-animate { animation: none; } }
        .mp-sheet   { animation: sheetUp .38s cubic-bezier(.22,1,.36,1) both; }
        /* 行は押した瞬間に沈む(離してからではない) */
        .mp-card button:active { background: rgba(58,50,16,0.06); }
        .mp-row { display: flex; align-items: center; padding: 16px 16px; border-bottom: 1px solid var(--a-sep); }
        .mp-row:last-child { border-bottom: none; }
        button { -webkit-tap-highlight-color: transparent; }
      `}</style>

      <HomeHeader
        homePath="/home"
        myPagePath="/home/mypage"
        menuItems={getCommonMenuItems(router, "user")}
      />

      {/* Toast */}
      {error && (
        <div style={{ position: 'fixed', top: 76, left: '50%', transform: 'translateX(-50%)', background: '#4A1010', color: '#fff', padding: '12px 16px', borderRadius: 14, fontSize: 13, fontWeight: 600, zIndex: 200, display: 'flex', alignItems: 'center', gap: 8, width: 'max-content', maxWidth: 'calc(100vw - 32px)' }} className="mp-animate">
          <FiAlertCircle size={15} />{error}
        </div>
      )}
      {success && (
        <div style={{ position: 'fixed', top: 76, left: '50%', transform: 'translateX(-50%)', background: 'var(--fill-key)', color: '#fff', padding: '12px 16px', borderRadius: 14, fontSize: 13, fontWeight: 600, zIndex: 200, display: 'flex', alignItems: 'center', gap: 8, width: 'max-content', maxWidth: 'calc(100vw - 32px)' }} className="mp-animate">
          <FiCheck size={15} />{success}
        </div>
      )}

      <div className="pc-page page-w gutter" style={{ margin: '0 auto', paddingTop: 16 }}>

        {/* ── プロフィールカード ── */}
        <div data-tutorial="mypage-profile" className="mp-card a-card mp-animate tech-corners" style={{ marginBottom: 24, overflow: 'hidden', ['--tech-reveal-delay' as string]: '0.02s' } as React.CSSProperties}>

          {/* 帯。黄色の波(.tx-waves)。文字は黄色い板の上に白で置く */}
          <div className="tx-waves" style={{ minHeight: 128, padding: 12, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
            <button type="button" onClick={shareProfileCard} disabled={sharingProfile} className="fill-key pressable"
              style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, border: 'none', borderRadius: 12, padding: '0 16px', cursor: 'pointer', flexShrink: 0 }}>
              {sharingProfile ? <Loader size={20} light /> : <FiShare2 size={15} style={{ color: '#fff' }} />}
              <span className="tech-label" style={{ fontSize: 10, color: '#fff' }}>SHARE</span>
            </button>

            <div className="on-yellow fill-key" style={{ borderRadius: 14, padding: '12px 16px', textAlign: 'right' }}>
              <p className="term-prompt-arrow" style={{ fontFamily: 'var(--stack-mono)', fontSize: 10, fontWeight: 600, color: 'var(--label2)', letterSpacing: '0.08em', marginBottom: 4 }}>トナメ偏差値</p>
              <p className="tech-num" style={{ fontSize: tourStats.plays === 0 ? 24 : 'clamp(32px, 10.5vw, 44px)', fontWeight: 700, lineHeight: 1, letterSpacing: '-0.05em', color: '#fff' }}>
                {tourStats.plays === 0 ? "集計中" : (profile.rrRating ?? 0)}
              </p>
              {tourStats.plays === 0 && (
                <p className="term-comment" style={{ fontFamily: 'var(--stack-mono)', fontSize: 9, color: 'var(--label3)', marginTop: 4 }}>
                  pending results
                </p>
              )}
            </div>
          </div>

          {/* アバター */}
          <div style={{ padding: '0 24px', marginTop: -40, marginBottom: 16 }}>
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <div style={{ width: 80, height: 80, borderRadius: '50%', border: '4px solid #FFFDF6', overflow: 'hidden', background: '#F6F1DE', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {previewUrl || profile.iconUrl
                  ? <img src={previewUrl ?? profile.iconUrl} alt="icon" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <PlayerAvatar size={80} radius={0} />
                }
                {savingIcon && (
                  <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%' }}>
                    <Loader size={26} light />
                  </div>
                )}
              </div>
              <button type="button" onClick={openIconPicker} aria-label="アイコンを変更"
                style={{ position: 'absolute', bottom: -10, right: -10, width: 44, height: 44, background: 'none', border: 'none', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                <span className="fill-key" style={{ width: 28, height: 28, borderRadius: '50%', border: '2px solid #FFFDF6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FiCamera size={13} style={{ color: '#fff' }} />
                </span>
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} />
            </div>
          </div>

          {/* 名前 */}
          <div style={{ padding: '0 24px 8px' }}>
            {isEditingName ? (
              <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <input
                  type="text"
                  value={draftName}
                  onChange={e => setDraftName(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") saveName(); if (e.key === "Escape") { setDraftName(profile.name ?? ""); setIsEditingName(false) } }}
                  autoFocus
                  style={{ flex: 1, height: 44, borderRadius: 999, border: 'none', background: 'rgba(120,106,48,0.10)', boxShadow: 'inset 0 0 0 1px rgba(242, 169, 0,0.32)', padding: '0 16px', fontSize: 16, fontFamily: 'inherit', outline: 'none', color: 'var(--label)' }}
                  placeholder="名前を入力"
                />
                <button type="button" onClick={saveName} disabled={savingName}
                  style={{ width: 44, height: 44, borderRadius: 999, background: 'var(--fill-key)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: savingName ? 0.6 : 1 }}>
                  <FiCheck size={18} style={{ color: '#fff' }} />
                </button>
                <button type="button" onClick={() => { setDraftName(profile.name ?? ""); setIsEditingName(false) }}
                  style={{ width: 44, height: 44, borderRadius: 999, background: 'rgba(120,106,48,0.12)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  <FiX size={18} style={{ color: 'var(--label2)' }} />
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <h2 className="line-clamp-2" style={{ fontSize: 22, fontWeight: 700, color: 'var(--label)', letterSpacing: '-0.02em', lineHeight: 1.3, margin: 0, minWidth: 0 }}>{profile.name || "名前未設定"}</h2>
                <button type="button" onClick={() => { setError(""); setSuccess(""); setIsEditingName(true) }}
                  aria-label="名前を変更" className="k-ico">
                  <span><FiEdit2 size={15} /></span>
                </button>
              </div>
            )}

            {/* Player ID */}
            <button type="button" onClick={copyPlayerId}
              style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F6F1DE', borderRadius: 12, minHeight: 44, padding: '0 16px', border: 'none', cursor: 'pointer', marginBottom: 16, width: '100%' }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--label3)', fontFamily: 'var(--stack-mono)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>{profile.playerId || "@loading"}</span>
              {copySuccess
                ? <FiCheck size={14} style={{ color: '#34C759', flexShrink: 0 }} />
                : <FiCopy size={14} style={{ color: 'var(--label3)', flexShrink: 0 }} />
              }
            </button>
          </div>

          {/* ── 拡張プロフィール ── */}
          <div style={{ borderTop: '1px solid var(--hairline)', padding: '16px 24px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <p className="term-comment" style={{ fontSize: 11, fontWeight: 600, color: 'var(--label3)', letterSpacing: '0.06em' }}>プロフィール詳細</p>
              <button type="button"
                onClick={() => { setDraftRegion(profile.region ?? ""); setDraftFavoriteHand(profile.favoriteHand ?? ""); setDraftPokerHistory(profile.pokerHistory ?? ""); setDraftAffiliation({ affiliation: profile.affiliation ?? "", affiliationStoreId: profile.affiliationStoreId ?? null, affiliationIconUrl: profile.affiliationIconUrl ?? null }); setIsEditingExtProfile(true) }}
                style={{ display: 'flex', alignItems: 'center', gap: 4, minHeight: 44, margin: '-12px -8px -12px 0', padding: '0 8px', background: 'none', border: 'none', cursor: 'pointer' }}>
                <FiEdit2 size={13} style={{ color: 'var(--accent-ink)' }} />
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent-ink)' }}>編集</span>
              </button>
            </div>
            <div className="k-rows">
              {[
                { icon: profile.affiliationIconUrl
                    // eslint-disable-next-line @next/next/no-img-element -- 店舗のアイコン(data URL)
                    ? <img src={profile.affiliationIconUrl} alt="" style={{ width: 16, height: 16, borderRadius: '50%', objectFit: 'cover' }} />
                    : <Users size={14} strokeWidth={2} color="var(--accent-ink)" aria-hidden />, label: '所属', value: profile.affiliation },
                { icon: <MapPin size={14} strokeWidth={2} color="var(--accent-ink)" aria-hidden />, label: '地域', value: profile.region },
                { icon: <Spade size={14} strokeWidth={2} color="var(--accent-ink)" aria-hidden />, label: '好きなハンド', value: profile.favoriteHand },
                { icon: <Clock size={14} strokeWidth={2} color="var(--accent-ink)" aria-hidden />, label: 'ポーカー歴', value: profile.pokerHistory },
              ].map(item => (
                <div key={item.label} className="k-row" style={{ minHeight: 44 }}>
                  <span style={{ display: 'flex', flexShrink: 0 }}>{item.icon}</span>
                  <span style={{ fontSize: 13, color: 'var(--label2)', flexShrink: 0 }}>{item.label}</span>
                  <span style={{ flex: 1, minWidth: 0, textAlign: 'right', fontSize: 14, fontWeight: 600, color: item.value ? 'var(--label)' : 'var(--label3)' }}>{item.value || '未設定'}</span>
                </div>
              ))}
            </div>
          </div>

          {/* 誕生日 */}
          <div style={{ borderTop: '1px solid var(--hairline)', padding: '16px 24px 16px' }}>
            <p className="term-comment" style={{ fontSize: 11, fontWeight: 600, color: 'var(--label3)', letterSpacing: '0.06em', marginBottom: 8 }}>誕生日</p>
            {!profile.birthday ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="date" aria-label="誕生日" value={birthday} onChange={e => setBirthday(e.target.value)}
                  style={{ flex: 1, height: 44, borderRadius: 10, border: '1.5px solid rgba(0,0,0,0.12)', padding: '0 16px', fontSize: 14, fontFamily: 'inherit', color: 'var(--label)', background: '#fff', outline: 'none' }} />
                <button type="button" onClick={saveBirthday}
                  style={{ height: 44, padding: '0 24px', borderRadius: 999, background: 'var(--fill-key)', border: 'none', fontSize: 13, fontWeight: 700, color: '#fff', cursor: 'pointer', flexShrink: 0 }}>
                  保存
                </button>
              </div>
            ) : (
              <p className="tech-num" style={{ fontSize: 15, fontWeight: 600, color: 'var(--label)' }}>{profile.birthday}</p>
            )}
            {!profile.birthday && <p style={{ fontSize: 11, color: '#7A2020', marginTop: 8 }}>※一度設定すると変更できません</p>}
          </div>
        </div>

        {/* ── 設定リスト ── */}
        <div data-tutorial="mypage-settings" className="mp-card a-card mp-animate tech-corners" style={{ marginBottom: 24, overflow: 'hidden', ['--tech-reveal-delay' as string]: '0.10s' } as React.CSSProperties}>
          <button type="button" onClick={() => router.push("/home/mypage/password")}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 16, padding: '16px 16px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid var(--hairline)' }}>
            <FiLock size={19} style={{ color: 'var(--label)', flexShrink: 0 }} />
            <span style={{ flex: 1, fontSize: 15, fontWeight: 500, color: 'var(--label)' }}>パスワード変更</span>
            <FiChevronRight size={16} style={{ color: 'var(--label3)' }} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 16px' }}>
            <FiUser size={19} style={{ color: 'var(--label)', flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 15, fontWeight: 500, color: 'var(--label)', marginBottom: 4 }}>入店中の表示</p>
              <p style={{ fontSize: 11, color: 'var(--label3)' }}>オフにすると「入店中のプレイヤーを見る」に表示されません</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!uid) return
                const next = !showInStore
                setShowInStore(next)
                await setDoc(doc(db, "users", uid), { showInStore: next }, { merge: true })
              }}
              role="switch"
              aria-checked={showInStore}
              aria-label="入店中の表示"
              className="a-switch"
            />
          </div>
        </div>

        {/* ── アカウント操作 ── */}
        <div className="mp-card a-card mp-animate tech-corners" style={{ marginBottom: 24, overflow: 'hidden', ['--tech-reveal-delay' as string]: '0.16s' } as React.CSSProperties}>
          <button type="button" onClick={logout}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 16, padding: '16px 16px', background: 'none', borderBottom: '1px solid var(--hairline)', borderLeft: 'none', borderRight: 'none', borderTop: 'none', cursor: 'pointer', textAlign: 'left' }}>
            <FiLogOut size={19} style={{ color: 'var(--label)', flexShrink: 0 }} />
            <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--label)' }}>ログアウト</span>
            <FiChevronRight size={16} style={{ color: 'var(--label3)', marginLeft: 'auto' }} />
          </button>
          <button type="button" onClick={() => setShowDeleteConfirm(true)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 16, padding: '16px 16px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
            <FiAlertCircle size={19} style={{ color: '#C62828', flexShrink: 0 }} />
            <span style={{ fontSize: 15, fontWeight: 500, color: '#C62828' }}>アカウントを削除</span>
            <FiChevronRight size={16} style={{ color: 'var(--label3)', marginLeft: 'auto' }} />
          </button>
        </div>

      </div>

      {/* ── 拡張プロフィール編集シート ── */}
      {isEditingExtProfile && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setIsEditingExtProfile(false)}>
          <div ref={extSheetDrag} className="mp-sheet a-sheet" style={{ width: '100%', maxWidth: 480, padding: '16px 24px 48px', maxHeight: '92dvh', overflowY: 'auto' }}
            onClick={e => e.stopPropagation()}>
            <div className="a-grabber" style={{ marginTop: 0, marginBottom: 24 }} />
            <p style={{ fontSize: 17, fontWeight: 700, color: 'var(--label)', marginBottom: 24 }}>プロフィール詳細を編集</p>

            {/* 所属(オーナー指定・2026-11-03) */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, color: 'var(--label3)', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center' }}><Users size={12} strokeWidth={2} color="currentColor" aria-hidden style={{ verticalAlign: '-2px', marginRight: 4 }} />所属</label>
              <AffiliationPicker value={draftAffiliation} onChange={setDraftAffiliation} joinedStoreIds={Array.isArray(profile.joinedStores) ? profile.joinedStores : []} />
            </div>

            {/* 地域 */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, color: 'var(--label3)', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center' }}><MapPin size={12} strokeWidth={2} color="currentColor" aria-hidden style={{ verticalAlign: '-2px', marginRight: 4 }} />地域</label>
              <input type="text" value={draftRegion} onChange={e => setDraftRegion(e.target.value)}
                placeholder="例: 東京都" maxLength={30}
                style={{ width: '100%', height: 44, borderRadius: 12, border: '1.5px solid rgba(0,0,0,0.12)', padding: '0 16px', fontSize: 15, color: 'var(--label)', background: '#F6F1DE', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }} />
            </div>

            {/* 好きなハンド */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, color: 'var(--label3)', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center' }}><Spade size={12} strokeWidth={2} color="currentColor" aria-hidden style={{ verticalAlign: '-2px', marginRight: 4 }} />好きなハンド</label>
              <input type="text" value={draftFavoriteHand} onChange={e => setDraftFavoriteHand(e.target.value)}
                placeholder="例: AA, KK, AKs" maxLength={20}
                style={{ width: '100%', height: 44, borderRadius: 12, border: '1.5px solid rgba(0,0,0,0.12)', padding: '0 16px', fontSize: 15, color: 'var(--label)', background: '#F6F1DE', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }} />
            </div>

            {/* ポーカー歴 */}
            <div style={{ marginBottom: 32 }}>
              <label style={{ fontSize: 12, color: 'var(--label3)', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center' }}><Clock size={12} strokeWidth={2} color="currentColor" aria-hidden style={{ verticalAlign: '-2px', marginRight: 4 }} />ポーカー歴</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {['1年未満', '1〜3年', '3〜5年', '5年以上'].map(opt => (
                  <button key={opt} type="button" onClick={() => setDraftPokerHistory(opt)}
                    style={{ padding: '8px 24px', borderRadius: 999, border: 'none', minHeight: 44, background: draftPokerHistory === opt ? 'var(--fill-key)' : '#F6F1DE', fontSize: 13, fontWeight: draftPokerHistory === opt ? 700 : 500, color: draftPokerHistory === opt ? '#fff' : 'var(--label2)', cursor: 'pointer', transition: 'background 240ms cubic-bezier(0.32,0.72,0,1)' }}>
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" onClick={saveExtProfile} disabled={savingExtProfile}
              style={{ width: '100%', height: 52, borderRadius: 16, background: 'var(--fill-key)', border: 'none', fontSize: 15, fontWeight: 700, color: '#fff', cursor: 'pointer', opacity: savingExtProfile ? 0.7 : 1 }}>
              {savingExtProfile ? '保存中...' : '保存する'}
            </button>
          </div>
        </div>
      )}

      {/* ── アカウント削除確認モーダル ── */}
      {showDeleteConfirm && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setShowDeleteConfirm(false)}>
          <div ref={delSheetDrag} className="mp-sheet a-sheet" style={{ width: '100%', maxWidth: 480, padding: '16px 24px 40px' }}
            onClick={e => e.stopPropagation()}>
            <div className="a-grabber" style={{ marginTop: 0, marginBottom: 24 }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
              <div style={{ width: 44, height: 44, borderRadius: 14, background: '#4A1010', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <FiAlertCircle size={22} style={{ color: '#fff' }} />
              </div>
              <div>
                <p style={{ fontSize: 17, fontWeight: 700, color: 'var(--label)' }}>アカウント削除</p>
                <p style={{ fontSize: 12, color: 'var(--label3)', marginTop: 4 }}>この操作は取り消せません</p>
              </div>
            </div>
            <div style={{ background: 'rgba(74,16,16,0.06)', border: '1px solid rgba(74,16,16,0.15)', borderRadius: 14, padding: '16px 16px', marginBottom: 24 }}>
              <p style={{ fontSize: 13, color: '#7A2020', fontWeight: 600, marginBottom: 4 }}>以下のデータが失われます</p>
              <p style={{ fontSize: 12, color: 'var(--label2)', lineHeight: 1.7 }}>• 保持チップ・レート・戦績<br/>• すべてのアカウント情報</p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => setShowDeleteConfirm(false)} disabled={isDeleting}
                style={{ flex: 1, height: 50, borderRadius: 14, border: '1.5px solid rgba(0,0,0,0.12)', background: '#fff', fontSize: 15, fontWeight: 600, color: 'var(--label)', cursor: 'pointer', opacity: isDeleting ? 0.6 : 1 }}>
                キャンセル
              </button>
              <button type="button" onClick={deleteAccount} disabled={isDeleting}
                style={{ flex: 1, height: 50, borderRadius: 14, border: 'none', background: '#4A1010', fontSize: 15, fontWeight: 700, color: '#fff', cursor: 'pointer', opacity: isDeleting ? 0.6 : 1 }}>
                {isDeleting ? "削除中..." : "削除する"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ボトムナビ ── */}
      <PlayerBottomNav />

      {/* マイページチュートリアル（初回のみ） */}
      {showMypageTutorial && (
        <TutorialOverlay
          steps={MYPAGE_TUTORIAL_STEPS}
          onDone={markMypageTutorialDone}
          onSkip={markMypageTutorialDone}
        />
      )}
    </main>
    </>
    <HandHistoryModal userId={uid} creatorName={profile?.name ?? ""} />
    </>
  )
}

const MYPAGE_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: 'mypage-profile',
    title: 'プロフィール',
    body: 'アイコン・名前・地域などプロフィールを設定できます。プロフィールカードをシェアする機能もあります。',
    spotlightPadding: 0,
    spotlightRadius: 20,
  },
  {
    target: 'mypage-settings',
    title: '設定',
    body: 'パスワード変更や入店中の表示設定などはここから行えます。',
    spotlightPadding: 0,
    spotlightRadius: 20,
  },
]

"use client"

import { Ticket } from 'lucide-react'
import Loader from "@/components/Loader"
import RrCheckbox from "@/components/RrCheckbox"
import HomeHeader from "@/components/HomeHeader"
import PlayerBottomNav from "@/components/PlayerBottomNav"
import { useRouter } from "next/navigation"
import { getCommonMenuItems } from "@/components/commonMenuItems"
import { useEffect, useState } from "react"
import { auth, db } from "@/lib/firebase"
import { collection, getDocs, getDoc, doc, updateDoc, serverTimestamp, addDoc, setDoc } from "firebase/firestore"
import { FiCreditCard } from "react-icons/fi"

const STAMP_GOAL = 12

type StampCard = {
  storeId: string
  storeName: string
  stampCount: number
  lastStampAt: Date | null
  couponName: string
  iconUrl?: string
}

type Coupon = {
  id: string
  name: string
  isUsed?: boolean
  expiresAt?: any
  storeId?: string
  createdAt?: any
  /** 店舗が付与したチケット(lib/tickets.ts)の詳細・付与した店・使える店 */
  description?: string | null
  storeName?: string
  usableStoreNames?: string[]
}

function formatDate(d: Date | null): string {
  if (!d) return ""
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffDays = Math.floor(diffMs / 86400000)
  if (diffDays === 0) return "今日"
  if (diffDays === 1) return "昨日"
  if (diffDays < 7) return `${diffDays}日前`
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function isExpired(expiresAt: any): boolean {
  if (!expiresAt) return false
  if (typeof expiresAt.toDate === "function") return expiresAt.toDate() < new Date()
  return false
}

// ── Stamp dots: 6 per row × 2 rows ──────────────────────────────────────────
function StampGrid({ count, iconUrl }: { count: number; iconUrl?: string }) {
  const dots = Array.from({ length: STAMP_GOAL }, (_, i) => i < count)
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {[dots.slice(0, 6), dots.slice(6, 12)].map((row, r) => (
        <div key={r} style={{ display: "flex", gap: 8 }}>
          {row.map((filled, i) => (
            <div
              key={i}
              style={{
                width: "100%", maxWidth: 44, aspectRatio: "1", flex: "1 1 0", borderRadius: "50%",
                background: "transparent",
                border: filled ? "none" : "1.5px dashed #A8A18A",
                display: "flex", alignItems: "center", justifyContent: "center",
                boxShadow: filled ? "0 2px 6px rgba(0,0,0,0.18)" : "none",
                overflow: "hidden",
                transition: "all 0.15s ease",
              }}
            >
              {filled ? (
                iconUrl ? (
                  <img src={iconUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} />
                ) : (
                  <div style={{ width: "100%", height: "100%", borderRadius: "50%", background: "var(--fill-key)" }} />
                )
              ) : null}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// ── チケット風クーポンカード ────────────────────────────────────────────────
function CouponCard({ coupon, onUse, isUsed }: { coupon: Coupon; onUse: () => void; isUsed: boolean }) {
  return (
    <div
      style={{
        position: "relative",
        background: isUsed ? "#F6F1DE" : "var(--paper)",
        borderRadius: 16,
        overflow: "hidden",
        boxShadow: isUsed ? "none" : "var(--card-shadow)",
                display: "flex",
      }}
    >
      {/* 半券。黄色い面にチケットの印 */}
      <div className={isUsed ? '' : 'fill-key'} style={{ width: 48, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isUsed ? '#E6E0C8' : undefined, color: isUsed ? 'var(--label3)' : '#fff' }}>
        <Ticket size={20} strokeWidth={2} aria-hidden />
      </div>

      {/* ミシン目区切り */}
      <div style={{
        width: 0, flexShrink: 0,
        borderLeft: "2px dashed rgba(138, 92, 0,0.3)",
      }} />

      {/* コンテンツ */}
      <div style={{ flex: 1, padding: "16px 16px", minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: isUsed ? "var(--label3)" : "var(--accent-ink)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 4 }}>
              {isUsed ? "USED" : "COUPON"}
            </p>
            <p style={{
              fontSize: 15, fontWeight: 700,
              color: isUsed ? "var(--label3)" : "#1C1C1E",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {coupon.name}
            </p>
            {coupon.description && (
              <p style={{ fontSize: 12, color: isUsed ? "var(--label3)" : "var(--label2)", marginTop: 4, lineHeight: 1.45, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {coupon.description}
              </p>
            )}
            {(coupon.usableStoreNames?.length || coupon.storeName) && (
              <p style={{ fontSize: 11, color: "var(--label3)", marginTop: 4 }}>
                使える店: {(coupon.usableStoreNames?.length ? coupon.usableStoreNames : [coupon.storeName]).join(" / ")}
              </p>
            )}
            {coupon.expiresAt && !isUsed && (
              <p style={{ fontSize: 11, color: "var(--label3)", marginTop: 4 }}>
                期限: {coupon.expiresAt.toDate().toLocaleDateString("ja-JP", { year: "numeric", month: "numeric", day: "numeric" })}
              </p>
            )}
          </div>
          {!isUsed && (
            <button
              onClick={onUse}
              style={{
                height: 44, padding: "0 16px", borderRadius: 99, border: "none",
                background: "var(--fill-key)",
                color: "#fff", fontSize: 12, fontWeight: 700, /* 金の面の上の文字は白(CLAUDE.md) */
                cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap",
              }}
            >
              使用する
            </button>
          )}
          {isUsed && (
            <div style={{ padding: "4px 8px", borderRadius: 99, background: "#E6E0C8" }}>
              <p style={{ fontSize: 11, color: "var(--label3)", fontWeight: 600 }}>使用済み</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function TicketsPage() {
  const router = useRouter()
  const [stampCards, setStampCards] = useState<StampCard[]>([])
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedCoupon, setSelectedCoupon] = useState<Coupon | null>(null)
  const [isChecked, setIsChecked] = useState(false)
  const [couponTab, setCouponTab] = useState<"active" | "used">("active")
  const [claiming, setClaiming] = useState<string | null>(null) // storeId being claimed

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!user) { setLoading(false); return }
      const uid = user.uid
      setUserId(uid)

      // ── スタンプカード ──────────────────────────────────────
      const stampSnap = await getDocs(collection(db, "users", uid, "storeStamp"))
      const cards: StampCard[] = []
      await Promise.all(
        stampSnap.docs.map(async (d) => {
          const storeId = d.id
          const { stampCount = 0, lastStampAt } = d.data()
          const storeDoc = await getDoc(doc(db, "stores", storeId))
          const storeName = storeDoc.data()?.name ?? storeId
          const couponName = storeDoc.data()?.checkinBonusCouponName ?? ""
          const iconUrl = storeDoc.data()?.iconUrl ?? ""
          const lastDate = lastStampAt?.toDate?.() ?? null
          cards.push({ storeId, storeName, stampCount, lastStampAt: lastDate, couponName, iconUrl })
        })
      )
      cards.sort((a, b) => (b.lastStampAt?.getTime() ?? 0) - (a.lastStampAt?.getTime() ?? 0))
      setStampCards(cards)

      // ── クーポン ────────────────────────────────────────────
      const couponSnap = await getDocs(collection(db, "users", uid, "tickets"))
      const list: Coupon[] = couponSnap.docs.map(d => ({ id: d.id, ...d.data() } as Coupon))
      setCoupons(list)

      setLoading(false)
    })
    return () => unsub()
  }, [])

  // スタンプ12個 → クーポン取得
  const claimCoupon = async (card: StampCard) => {
    if (!userId || !card.couponName) return
    setClaiming(card.storeId)
    try {
      // tickets コレクションにクーポン追加
      const ticketRef = await addDoc(collection(db, "users", userId, "tickets"), {
        name: card.couponName,
        storeId: card.storeId,
        isUsed: false,
        createdAt: serverTimestamp(),
      })
      // スタンプをリセット
      await setDoc(doc(db, "users", userId, "storeStamp", card.storeId), { stampCount: 0 }, { merge: true })
      // ローカル state 更新
      setStampCards(prev => prev.map(c => c.storeId === card.storeId ? { ...c, stampCount: 0 } : c))
      setCoupons(prev => [...prev, { id: ticketRef.id, name: card.couponName, storeId: card.storeId, isUsed: false }])
      setCouponTab("active")
    } finally {
      setClaiming(null)
    }
  }

  const activeCoupons = coupons.filter(c => !c.isUsed && !isExpired(c.expiresAt))
  const usedCoupons = coupons.filter(c => c.isUsed || isExpired(c.expiresAt))

  return (
    <main className="min-h-screen pb-32" style={{ background: "transparent" }}>
      <HomeHeader
        homePath="/home"
        myPagePath="/home/mypage"
        showNotifications
        menuItems={getCommonMenuItems(router, "user")}
      />

      <div className="pc-page page-w gutter mx-auto pt-6 space-y-6">

        {/* ── スタンプカード ──────────────────────────────────── */}
        <section>
          <h2 className="text-[13px] font-semibold tracking-widest uppercase mb-4" style={{ color: "var(--label3)" }}>
            スタンプカード
          </h2>

          {loading ? (
            <div style={{ background: 'var(--paper)', borderRadius: 20, padding: "24px 0", textAlign: "center" }}>
              <div style={{ display: "flex", justifyContent: "center" }}><Loader /></div>
            </div>
          ) : stampCards.length === 0 ? (
            <div className="rr-dots" style={{ borderRadius: 20, padding: "32px 24px", textAlign: "center" }}>
              <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'center' }}><Ticket size={36} strokeWidth={2} color="var(--label3)" aria-hidden /></div>
              <p style={{ fontSize: 14, fontWeight: 600, color: "#1C1C1E", marginBottom: 4 }}>スタンプカードがありません</p>
              <p style={{ fontSize: 12, color: "var(--label3)", lineHeight: 1.5 }}>店舗に入店するとスタンプが貯まります</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {stampCards.map((card) => {
                const pct = Math.min(card.stampCount / STAMP_GOAL, 1)
                const done = card.stampCount >= STAMP_GOAL
                return (
                  <div key={card.storeId} style={{ background: 'var(--paper)', borderRadius: 20, padding: "16px 16px", boxShadow: 'var(--card-shadow)' }}>
                    {/* 店舗名 + バッジ/カウント */}
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16 }}>
                      <div style={{ flex: 1, minWidth: 0, marginRight: 16 }}>
                        <p style={{ fontSize: 15, fontWeight: 700, color: "#1C1C1E", letterSpacing: -0.2, lineHeight: 1.3, marginBottom: 4 }}>
                          {card.storeName}
                        </p>
                        {card.couponName && (
                          <p style={{ fontSize: 11, color: "var(--accent-ink)", fontWeight: 500, lineHeight: 1.3 }}>
                            {STAMP_GOAL}スタンプで {card.couponName}
                          </p>
                        )}
                      </div>
                      {done ? (
                        <button
                          onClick={() => claimCoupon(card)}
                          disabled={claiming === card.storeId}
                          style={{
                            background: "var(--fill-key)",
                            borderRadius: 10, border: "none", cursor: "pointer",
                            minHeight: 44, padding: "0 16px",
                            flexShrink: 0, opacity: claiming === card.storeId ? 0.6 : 1,
                          }}
                        >
                          <p style={{ fontSize: 11, color: "#fff", fontWeight: 700, letterSpacing: 0.3, whiteSpace: "nowrap" }}>
                            {claiming === card.storeId ? "取得中…" : "クーポンを獲得する"}
                          </p>
                        </button>
                      ) : (
                        <div style={{ textAlign: "right", flexShrink: 0 }}>
                          <span style={{ fontSize: 22, fontWeight: 800, color: "#1C1C1E", fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>
                            {card.stampCount}
                          </span>
                          <span style={{ fontSize: 13, fontWeight: 500, color: "var(--label3)" }}>/{STAMP_GOAL}</span>
                        </div>
                      )}
                    </div>

                    {/* スタンプグリッド */}
                    <StampGrid count={card.stampCount} iconUrl={card.iconUrl} />

                    {/* プログレスバー + 最終入店 */}
                    <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ flex: 1, height: 4, borderRadius: 99, background: "#F6F1DE", overflow: "hidden" }}>
                        <div style={{
                          height: "100%", width: "100%", transform: `scaleX(${pct})`, transformOrigin: "left", borderRadius: 99,
                          background: "var(--fill-key)",
                          transition: "transform 0.4s ease",
                        }} />
                      </div>
                      {card.lastStampAt && (
                        <p style={{ fontSize: 11, color: "var(--label3)", whiteSpace: "nowrap", flexShrink: 0 }}>
                          最終入店 {formatDate(card.lastStampAt)}
                        </p>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* ── クーポン ────────────────────────────────────────── */}
        {!loading && (
          <section>
            <h2 className="text-[13px] font-semibold tracking-widest uppercase mb-4" style={{ color: "var(--label3)" }}>
              クーポン
            </h2>

            {/* タブ */}
            <div className="rr-seg mb-4" role="tablist" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
              {([{ key: "active", label: `未使用 ${activeCoupons.length > 0 ? `(${activeCoupons.length})` : ""}` }, { key: "used", label: "使用済み" }] as const).map(tab => (
                <button key={tab.key} type="button" role="tab" aria-selected={couponTab === tab.key} onClick={() => setCouponTab(tab.key)}>
                  {tab.label}
                </button>
              ))}
            </div>

            {couponTab === "active" ? (
              activeCoupons.length === 0 ? (
                <p className="rr-empty" style={{ fontSize: 13, color: "var(--label3)" }}>未使用のクーポンはありません</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {activeCoupons.map(coupon => (
                    <CouponCard
                      key={coupon.id}
                      coupon={coupon}
                      isUsed={false}
                      onUse={() => { setSelectedCoupon(coupon); setIsChecked(false) }}
                    />
                  ))}
                </div>
              )
            ) : (
              usedCoupons.length === 0 ? (
                <p className="rr-empty" style={{ fontSize: 13, color: "var(--label3)" }}>使用済みのクーポンはありません</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {usedCoupons.map(coupon => (
                    <CouponCard key={coupon.id} coupon={coupon} isUsed={true} onUse={() => {}} />
                  ))}
                </div>
              )
            )}
          </section>
        )}

      </div>

      <PlayerBottomNav />

      {/* ── クーポン使用モーダル ─────────────────────────────── */}
      {selectedCoupon && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 200,
            background: "rgba(0,0,0,0.45)", 
            display: "flex", alignItems: "flex-end", justifyContent: "center",
          }}
          onClick={() => setSelectedCoupon(null)}
        >
          <div
            style={{ background: 'var(--paper)', borderRadius: "24px 24px 0 0", padding: "16px clamp(16px, 5vw, 24px) calc(24px + env(safe-area-inset-bottom, 0px))", width: "100%", maxWidth: 420 }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ width: 36, height: 4, borderRadius: 99, background: "#CFC8AC", margin: "0 auto 24px" }} />

            <div style={{ width: 56, height: 56, borderRadius: 16, background: "rgba(242, 169, 0,0.12)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
              <FiCreditCard size={26} color="var(--accent-ink)" />
            </div>
            <p className="font-display" style={{ fontSize: 18, fontWeight: 700, color: "#1C1C1E", textAlign: "center", marginBottom: 8 }}>
              {selectedCoupon.name}
            </p>
            {selectedCoupon.description && (
              <p style={{ fontSize: 13, color: "var(--label2)", textAlign: "center", marginBottom: 8, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{selectedCoupon.description}</p>
            )}
            {(selectedCoupon.usableStoreNames?.length || selectedCoupon.storeName) && (
              <p style={{ fontSize: 12, color: "var(--label2)", textAlign: "center", marginBottom: 8 }}>
                使える店: {(selectedCoupon.usableStoreNames?.length ? selectedCoupon.usableStoreNames : [selectedCoupon.storeName]).join(" / ")}
              </p>
            )}
            <p className="term-comment" style={{ fontSize: 13, color: "var(--label3)", textAlign: "center", marginBottom: 24, lineHeight: 1.5 }}>
              スタッフにこの画面を見せてください
            </p>

            <RrCheckbox checked={isChecked} onChange={setIsChecked}
              style={{ display: "flex", gap: 16, background: "#F6F1DE", borderRadius: 14, padding: "16px 16px", marginBottom: 16 }}>
              <span style={{ fontSize: 14, fontWeight: 500, color: "#1C1C1E" }}>スタッフが確認しました</span>
            </RrCheckbox>

            <button
              disabled={!isChecked}
              onClick={async () => {
                if (!selectedCoupon || !userId) return
                await updateDoc(doc(db, "users", userId, "tickets", selectedCoupon.id), {
                  isUsed: true, usedAt: serverTimestamp()
                })
                setCoupons(prev => prev.map(c => c.id === selectedCoupon.id ? { ...c, isUsed: true } : c))
                setSelectedCoupon(null)
              }}
              style={{
                width: "100%", height: 52, borderRadius: 14, border: "none", cursor: isChecked ? "pointer" : "default",
                background: isChecked ? "var(--fill-key)" : "#E6E0C8",
                color: isChecked ? "#fff" : "var(--label3)",
                fontSize: 16, fontWeight: 700,
                boxShadow: isChecked ? "none" : "none",
                transition: "all 0.2s ease",
              }}
            >
              使用済みにする
            </button>
            <button
              onClick={() => setSelectedCoupon(null)}
              style={{ width: "100%", height: 44, background: "transparent", border: "none", fontSize: 15, color: "var(--label3)", marginTop: 8, cursor: "pointer" }}
            >
              キャンセル
            </button>
          </div>
        </div>
      )}
    </main>
  )
}

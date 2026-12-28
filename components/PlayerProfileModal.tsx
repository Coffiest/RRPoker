'use client'

import { Clock, MapPin, Spade, Trophy, Users } from 'lucide-react'
import PlayerAvatar from "@/components/PlayerAvatar"
import Loader from "@/components/Loader"
import { useDragToClose } from "@/lib/useDragToClose"
import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { doc, getDoc, getDocs, collection } from 'firebase/firestore'
import { FiUser } from 'react-icons/fi'

type PlayerData = {
  name?: string
  iconUrl?: string
  playerId?: string
  rrRating?: number
  region?: string
  favoriteHand?: string
  pokerHistory?: string
  /** 所属(サークル・よく行く店舗など)。店舗を選んだときは店舗 ID とアイコンも持つ */
  affiliation?: string
  affiliationStoreId?: string
  affiliationIconUrl?: string
}

type Stats = {
  plays: number
  itmCount: number
  totalCost: number
  totalReward: number
}

type Props = {
  uid: string | null
  onClose: () => void
}

function calcStats(docs: any[]): Stats {
  let plays = 0, itmCount = 0, totalCost = 0, totalReward = 0
  docs.forEach(item => {
    const ec = item.entryCount ?? 0, rc = item.reentryCount ?? 0, ac = item.addonCount ?? 0
    const ef = item.entryFee ?? 0, rf = item.reentryFee ?? 0, af = item.addonFee ?? 0
    const prize = item.prize ?? 0
    const rank = item.rank
    const buyin = ec * ef + rc * rf + ac * af
    const base = ef > 0 ? ef : rf > 0 ? rf : af
    totalCost += base > 0 ? buyin / base : 0
    totalReward += base > 0 ? prize / base : 0
    plays++
    if (typeof rank === 'number' && prize > 0) itmCount++
  })
  return { plays, itmCount, totalCost, totalReward }
}

export default function PlayerProfileModal({ uid, onClose }: Props) {
  // 下から出る画面を指で下に引いて閉じられるように(見た目は元のまま)
  const sheetDrag = useDragToClose(() => onClose())
  const [loading, setLoading] = useState(true)
  const [player, setPlayer] = useState<PlayerData | null>(null)
  const [stats, setStats] = useState<Stats>({ plays: 0, itmCount: 0, totalCost: 0, totalReward: 0 })

  useEffect(() => {
    if (!uid) return
    setLoading(true)
    setPlayer(null)
    setStats({ plays: 0, itmCount: 0, totalCost: 0, totalReward: 0 })

    const load = async () => {
      try {
        // 他の人の大会履歴(users/{uid}/tournamentHistory)は、以前のルールでは本人しか読めなかった。
        // 2 つを Promise.all でまとめて読んでいたため、履歴で断られるとプロフィールごと出なかった。
        // 本人の文書と履歴を別々に読み、履歴が読めないときは偏差値の集計(rrLeaderboard)で代わりに出す。
        const [userRes, histRes, lbRes] = await Promise.allSettled([
          getDoc(doc(db, 'users', uid)),
          getDocs(collection(db, 'users', uid, 'tournamentHistory')),
          getDoc(doc(db, 'rrLeaderboard', uid)),
        ])
        if (userRes.status !== 'fulfilled' || !userRes.value.exists()) return
        const data = userRes.value.data() ?? {}
        // 利用停止(BAN)中の人のプロフィールは出さない
        if (data.banned === true) return
        setPlayer({
          name: data.name,
          iconUrl: data.iconUrl,
          playerId: data.playerId,
          rrRating: typeof data.rrRating === 'number' ? data.rrRating : undefined,
          region: data.region,
          favoriteHand: data.favoriteHand,
          pokerHistory: data.pokerHistory,
          affiliation: typeof data.affiliation === 'string' ? data.affiliation : undefined,
          affiliationStoreId: typeof data.affiliationStoreId === 'string' ? data.affiliationStoreId : undefined,
          affiliationIconUrl: typeof data.affiliationIconUrl === 'string' ? data.affiliationIconUrl : undefined,
        })
        if (histRes.status === 'fulfilled') {
          setStats(calcStats(histRes.value.docs.map(d => d.data())))
        } else if (lbRes.status === 'fulfilled' && lbRes.value.exists()) {
          const lb = lbRes.value.data() ?? {}
          setStats({ plays: Number(lb.plays ?? 0), itmCount: NaN, totalCost: Number(lb.totalCost ?? 0), totalReward: Number(lb.totalReward ?? 0) })
        }
      } catch { /* ignore */ } finally {
        setLoading(false)
      }
    }
    void load()
  }, [uid])

  if (!uid) return null

  const itmRate = stats.plays > 0 && Number.isFinite(stats.itmCount) ? (stats.itmCount / stats.plays * 100).toFixed(1) : null
  const roi = stats.totalCost > 0
    ? ((stats.totalReward / stats.totalCost) * 100).toFixed(1)
    : null

  // RR Rating 表示（45未満はマスク）
  const rr = player?.rrRating
  const rrDisplay = rr !== undefined
    ? rr < 45 ? '< 45' : rr.toFixed(2)
    : '—'

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 500,
        background: 'rgba(0,0,0,0.45)',
        backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div ref={sheetDrag}
        style={{
          width: '100%', maxWidth: 440,
          background: '#fff',
          borderRadius: '24px 24px 0 0',
          maxHeight: '88vh',
          display: 'flex', flexDirection: 'column',
          paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* ドラッグハンドル */}
        <div style={{ width: 36, height: 4, borderRadius: 99, background: '#D1D1D6', margin: '16px auto 0', flexShrink: 0 }} />

        <div style={{ overflowY: 'auto', flex: 1, padding: '24px 24px 8px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '56px 0' }}>
              <div style={{ display: "flex", justifyContent: "center" }}><Loader /></div>
            </div>
          ) : player === null ? (
            <div style={{ textAlign: 'center', padding: '56px 0' }}>
              <p style={{ fontSize: 13, color: 'var(--label3)' }}>プレイヤー情報を取得できませんでした</p>
            </div>
          ) : (
            <>
              {/* ── アバター + 名前 */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, marginBottom: 24 }}>
                <div style={{
                  width: 84, height: 84, borderRadius: '50%',
                  overflow: 'hidden', background: '#F6F1DE',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: '3px solid rgba(240,199,1,0.25)',
                  flexShrink: 0,
                }}>
                  {player.iconUrl
                    ? <img src={player.iconUrl} alt={player.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <PlayerAvatar size={84} radius={0} />
                  }
                </div>
                <div style={{ textAlign: 'center' }}>
                  <p style={{ fontSize: 20, fontWeight: 700, color: '#1C1C1E', letterSpacing: '-0.4px' }}>
                    {player.name || 'プレイヤー'}
                  </p>
                  {player.playerId && (
                    <p style={{ fontSize: 13, color: 'var(--label3)', marginTop: 4 }}>{player.playerId}</p>
                  )}
                </div>
              </div>

              {/* ── RR Rating カード */}
              <div style={{
                background: 'linear-gradient(135deg, #FCF7DD, #FBEFB0)',
                border: '1px solid rgba(240,199,1,0.25)',
                borderRadius: 20,
                padding: '16px 24px',
                marginBottom: 16,
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              }}>
                <div>
                  <p className="tech-label tech-label-bracket" style={{ fontSize: 10, color: 'var(--accent-ink)', marginBottom: 8 }}>
                    RR Rating
                  </p>
                  <p className="tech-num" style={{ fontSize: 34, fontWeight: 800, color: '#1C1C1E', letterSpacing: '-1px', lineHeight: 1 }}>
                    {rrDisplay}
                  </p>
                </div>
                <div style={{
                  width: 54, height: 54, borderRadius: '50%',
                  background: 'var(--fill-key)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  <Trophy size={24} strokeWidth={2} color="var(--accent-ink)" aria-hidden />
                </div>
              </div>

              {/* ── トナメ統計グリッド */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 16 }}>
                {[
                  { label: '参加回数', value: stats.plays > 0 ? `${stats.plays}回` : '—' },
                  { label: 'インマネ率', value: itmRate ? `${itmRate}%` : '—' },
                  { label: 'ROI', value: roi ? `${roi}%` : '—' },
                ].map(({ label, value }) => (
                  <div key={label} style={{
                    background: '#F6F1DE', borderRadius: 16,
                    padding: '16px 8px', textAlign: 'center',
                  }}>
                    <p style={{ fontSize: 10, fontWeight: 600, color: 'var(--label3)', letterSpacing: '0.03em', marginBottom: 8 }}>
                      {label}
                    </p>
                    <p className="tech-num" style={{ fontSize: 16, fontWeight: 700, color: '#1C1C1E', letterSpacing: '-0.4px' }}>
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              {/* ── プロフィール詳細 */}
              {(player.affiliation || player.region || player.favoriteHand || player.pokerHistory) && (
                <div style={{ background: '#F6F1DE', borderRadius: 20, overflow: 'hidden' }}>
                  {[
                    { icon: player.affiliationIconUrl
                        // eslint-disable-next-line @next/next/no-img-element -- 店舗のアイコン(data URL)
                        ? <img src={player.affiliationIconUrl} alt="" style={{ width: 24, height: 24, borderRadius: '50%', objectFit: 'cover' }} />
                        : <Users size={20} strokeWidth={2} color="var(--accent-ink)" aria-hidden />, label: '所属', value: player.affiliation },
                    { icon: <MapPin size={20} strokeWidth={2} color="var(--accent-ink)" aria-hidden />, label: '地域', value: player.region },
                    { icon: <Spade size={20} strokeWidth={2} color="var(--accent-ink)" aria-hidden />, label: '好きなハンド', value: player.favoriteHand },
                    { icon: <Clock size={20} strokeWidth={2} color="var(--accent-ink)" aria-hidden />, label: 'ポーカー歴', value: player.pokerHistory },
                  ].filter(r => r.value).map(({ icon, label, value }, i, arr) => (
                    <div key={label} style={{
                      padding: '16px 16px',
                      borderBottom: i < arr.length - 1 ? '1px solid rgba(0,0,0,0.06)' : 'none',
                      display: 'flex', alignItems: 'center', gap: 16,
                    }}>
                      <span style={{ display: 'flex', flexShrink: 0 }}>{icon}</span>
                      <div>
                        <p style={{ fontSize: 10, color: 'var(--label3)', fontWeight: 600, marginBottom: 4, letterSpacing: '0.03em' }}>
                          {label}
                        </p>
                        <p style={{ fontSize: 14, fontWeight: 600, color: '#1C1C1E' }}>{value}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

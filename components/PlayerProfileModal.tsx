'use client'

import { Clock, MapPin, Spade, Users } from 'lucide-react'
import PlayerAvatar from "@/components/PlayerAvatar"
import Loader from "@/components/Loader"
import AppleSheet from "@/components/AppleSheet"
import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { doc, getDoc, getDocs, collection } from 'firebase/firestore'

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

  const itmRate = stats.plays > 0 && Number.isFinite(stats.itmCount) ? (stats.itmCount / stats.plays * 100).toFixed(1) : null
  const roi = stats.totalCost > 0
    ? ((stats.totalReward / stats.totalCost) * 100).toFixed(1)
    : null

  // RR Rating 表示（45未満はマスク）
  const rr = player?.rrRating
  const rrDisplay = rr !== undefined
    ? rr < 45 ? '< 45' : rr.toFixed(2)
    : '—'

  const details = player ? [
    { icon: player.affiliationIconUrl
        // eslint-disable-next-line @next/next/no-img-element -- 店舗のアイコン(data URL)
        ? <img src={player.affiliationIconUrl} alt="" style={{ width: 26, height: 26, borderRadius: '50%', objectFit: 'cover' }} />
        : <Users size={20} strokeWidth={2} aria-hidden />, label: '所属', value: player.affiliation },
    { icon: <MapPin size={20} strokeWidth={2} aria-hidden />, label: '地域', value: player.region },
    { icon: <Spade size={20} strokeWidth={2} aria-hidden />, label: '好きなハンド', value: player.favoriteHand },
    { icon: <Clock size={20} strokeWidth={2} aria-hidden />, label: 'ポーカー歴', value: player.pokerHistory },
  ].filter(r => r.value) : []

  return (
    <AppleSheet open={!!uid} onClose={onClose} zIndex={500} title={player?.playerId ?? 'プロフィール'}>
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0' }}><Loader /></div>
      ) : player === null ? (
        <p className="f-empty" style={{ padding: '64px 0' }}>プレイヤー情報を取得できませんでした</p>
      ) : (<>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '4px 0 24px', textAlign: 'center' }}>
          <PlayerAvatar src={player.iconUrl} size={96} />
          <p style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.3, color: 'var(--label)', overflowWrap: 'anywhere' }}>{player.name || 'プレイヤー'}</p>
        </div>

        <div className="f-group" style={{ textAlign: 'center' }}>
          <div style={{ padding: '18px 16px 16px' }}>
            <p className="tech-label" style={{ fontSize: 11, color: 'var(--label3)' }}>RR Rating</p>
            <p className="tech-num" style={{ fontSize: 48, fontWeight: 700, letterSpacing: '-0.05em', lineHeight: 1.15, color: 'var(--accent-ink)' }}>{rrDisplay}</p>
          </div>
          <div className="f-tiles" style={{ borderTop: '1px solid var(--hairline)' }}>
            {[
              { label: '参加回数', value: stats.plays > 0 ? `${stats.plays}回` : '—' },
              { label: 'インマネ率', value: itmRate ? `${itmRate}%` : '—' },
              { label: 'ROI', value: roi ? `${roi}%` : '—' },
            ].map(({ label, value }) => (
              <div key={label} style={{ padding: '12px 4px' }}>
                <p style={{ fontSize: 12, color: 'var(--label3)' }}>{label}</p>
                <p className="tech-num" style={{ marginTop: 2, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--label)' }}>{value}</p>
              </div>
            ))}
          </div>
        </div>

        {details.length > 0 && (
          <div className="f-group" style={{ marginTop: 16 }}>
            {details.map(({ icon, label, value }) => (
              <div key={label} className="f-row has-ico"><span className="f-i">{icon}</span><span style={{ flexShrink: 0 }}>{label}</span><span className="f-v">{value}</span></div>
            ))}
          </div>
        )}
      </>)}
    </AppleSheet>
  )
}

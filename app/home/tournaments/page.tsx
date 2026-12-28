"use client"

import PageHead from "@/components/PageHead"
import Loader from "@/components/Loader"
import { useDragToClose } from "@/lib/useDragToClose"
import BackButton from "@/components/BackButton"
import { useEffect, useState } from "react"
import { auth, db } from "@/lib/firebase"
import { collection, doc, getDoc, getDocs } from "firebase/firestore"
import { FiArrowLeft, FiAward, FiShare2, FiTrendingUp } from "react-icons/fi"
import { useRouter } from "next/navigation"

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

async function generateTournamentCard(opts: {
  tournamentName: string
  storeName: string
  dateStr: string
  rank: string
  buyin: number
  prize: number
  roi: number
  playerName: string
  rrRating: number
}): Promise<Blob> {
  const W = 375, H = 500
  const canvas = document.createElement('canvas')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = W * dpr
  canvas.height = H * dpr
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  const FONT = '-apple-system, BlinkMacSystemFont, "Hiragino Kaku Gothic ProN", sans-serif'
  const isITM = opts.rank !== '-' && opts.rank !== ''

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H)
  if (isITM) {
    bg.addColorStop(0, '#1C1505')
    bg.addColorStop(1, '#1C1C1E')
  } else {
    bg.addColorStop(0, '#1A1A1C')
    bg.addColorStop(1, '#242426')
  }
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Decorative glow
  if (isITM) {
    ctx.fillStyle = 'rgba(242, 169, 0,0.07)'
    ctx.beginPath(); ctx.arc(W * 0.8, H * 0.2, 160, 0, Math.PI * 2); ctx.fill()
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.02)'
    ctx.beginPath(); ctx.arc(-20, -20, 140, 0, Math.PI * 2); ctx.fill()
  }

  // Gold top bar
  const goldGrad = ctx.createLinearGradient(0, 0, W, 0)
  goldGrad.addColorStop(0, '#F2A900')
  goldGrad.addColorStop(1, '#F2A900')
  ctx.fillStyle = goldGrad
  ctx.fillRect(0, 0, W, 5)

  // App branding
  ctx.font = `600 12px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.textAlign = 'right'
  ctx.fillText('RR Poker', W - 18, 28)

  // Rank badge (ITM only)
  if (isITM) {
    const rankCX = W - 58, rankCY = 82, rankR = 36
    const rankGrad = ctx.createLinearGradient(rankCX - rankR, rankCY - rankR, rankCX + rankR, rankCY + rankR)
    rankGrad.addColorStop(0, '#F2A900'); rankGrad.addColorStop(1, '#F2A900')
    ctx.fillStyle = rankGrad
    ctx.beginPath(); ctx.arc(rankCX, rankCY, rankR, 0, Math.PI * 2); ctx.fill()
    // Shadow ring
    ctx.strokeStyle = 'rgba(242, 169, 0,0.3)'; ctx.lineWidth = 6
    ctx.beginPath(); ctx.arc(rankCX, rankCY, rankR + 5, 0, Math.PI * 2); ctx.stroke()
    ctx.font = `800 ${opts.rank.length > 2 ? 13 : 16}px ${FONT}`
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'
    ctx.fillText(opts.rank + '位', rankCX, rankCY + 6)
  }

  // Tournament name
  ctx.textAlign = 'left'
  ctx.font = `700 19px ${FONT}`; ctx.fillStyle = '#FFFFFF'
  let tname = opts.tournamentName
  const maxTW = isITM ? W - 140 : W - 44
  if (ctx.measureText(tname).width > maxTW) {
    while (tname.length > 0 && ctx.measureText(tname + '..').width > maxTW) tname = tname.slice(0, -1)
    tname += '..'
  }
  ctx.fillText(tname, 22, 56)

  // Date + store
  ctx.font = `400 12px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.fillText(`${opts.dateStr}  ·  ${opts.storeName}`, 22, 76)

  // Divider
  ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(22, 98); ctx.lineTo(W - 22, 98); ctx.stroke()

  // Stats cards
  const cardY = 114, cardH = 92
  const cardW = (W - 56) / 3
  const cards = [
    {
      label: '出費合計',
      value: opts.buyin.toLocaleString(),
      color: 'rgba(255,255,255,0.06)',
      valueColor: '#FFFFFF',
    },
    {
      label: '獲得',
      value: opts.prize > 0 ? opts.prize.toLocaleString() : '-',
      color: isITM ? 'rgba(242, 169, 0,0.14)' : 'rgba(255,255,255,0.06)',
      valueColor: isITM ? '#F2A900' : '#FFFFFF',
    },
    {
      label: 'ROI',
      value: opts.buyin > 0 ? `${opts.roi >= 0 ? '+' : ''}${opts.roi.toFixed(1)}%` : '-',
      color: opts.roi > 0 ? 'rgba(52,199,89,0.12)' : opts.roi < 0 ? 'rgba(255,59,48,0.12)' : 'rgba(255,255,255,0.06)',
      valueColor: opts.roi > 0 ? '#34C759' : opts.roi < 0 ? '#FF3B30' : '#FFFFFF',
    },
  ]

  cards.forEach((c, i) => {
    const cx = 22 + i * (cardW + 6)
    ctx.fillStyle = c.color
    roundRectCanvas(ctx, cx, cardY, cardW, cardH, 14); ctx.fill()
    ctx.font = `400 10px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.textAlign = 'center'
    ctx.fillText(c.label, cx + cardW / 2, cardY + 24)
    ctx.font = `700 17px ${FONT}`; ctx.fillStyle = c.valueColor
    ctx.fillText(c.value, cx + cardW / 2, cardY + 58)
  })

  // Player info section
  const playerY = cardY + cardH + 28
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(22, playerY - 14); ctx.lineTo(W - 22, playerY - 14); ctx.stroke()

  ctx.font = `600 14px ${FONT}`; ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'left'
  ctx.fillText(opts.playerName || 'Player', 22, playerY + 6)
  ctx.font = `400 11px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.fillText(`トナメ偏差値 ${opts.rrRating.toFixed(1)}`, 22, playerY + 22)

  // Bottom branding
  ctx.font = `500 11px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.26)'; ctx.textAlign = 'center'
  ctx.fillText('RR Poker でポーカーライフをシェア', W / 2, H - 18)

  // Gold bottom bar
  ctx.fillStyle = goldGrad
  ctx.fillRect(0, H - 5, W, 5)

  return new Promise<Blob>(res => canvas.toBlob(b => res(b!), 'image/png'))
}

// ─────────────────────────────────────────────────────────────

export default function TournamentHistoryPage() {
  // 下から出る画面を指で下に引いて閉じられるように(見た目は元のまま)
  const detailSheetDrag = useDragToClose(() => setSelectedItem(null))
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [history, setHistory] = useState<any[]>([])
  const [selectedItem, setSelectedItem] = useState<any | null>(null)
  const [playerInfo, setPlayerInfo] = useState({ name: '', rrRating: 0 })
  const [sharingCard, setSharingCard] = useState(false)

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async user => {
      setUserId(user?.uid ?? null)
      if (user) {
        const snap = await getDoc(doc(db, "users", user.uid))
        const data = snap.data() ?? {}
        setPlayerInfo({ name: data.name ?? '', rrRating: data.rrRating ?? 0 })
      }
    })
    return () => unsub()
  }, [])

  useEffect(() => {
    const fetchHistory = async () => {
      if (!userId) return
      const snap = await getDocs(collection(db, "users", userId, "tournamentHistory"))
      const list: any[] = []
      snap.forEach(docSnap => { list.push({ id: docSnap.id, ...docSnap.data() }) })
      list.sort((a, b) => (b.startedAt?.seconds ?? 0) - (a.startedAt?.seconds ?? 0))
      setHistory(list)
    }
    fetchHistory()
  }, [userId])

  const formatDateTime = (seconds?: number) => {
    if (!seconds) return ""
    const date = new Date(seconds * 1000)
    const pad = (v: number) => v.toString().padStart(2, "0")
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
  }

  const computeStats = (item: any) => {
    const entryCount = item.entryCount ?? 0
    const reentryCount = item.reentryCount ?? 0
    const addonCount = item.addonCount ?? 0
    const entryFee = item.entryFee ?? 0
    const reentryFee = item.reentryFee ?? 0
    const addonFee = item.addonFee ?? 0
    const prize = item.prize ?? 0
    const rank = item.rank ?? "-"
    const buyin = entryCount * entryFee + reentryCount * reentryFee + addonCount * addonFee
    let baseFee = 0
    if (entryFee > 0) baseFee = entryFee
    else if (reentryFee > 0) baseFee = reentryFee
    else baseFee = addonFee
    const cost = baseFee > 0 ? buyin / baseFee : 0
    const reward = baseFee > 0 ? prize / baseFee : 0
    const roi = cost > 0 ? ((reward - cost) / cost * 100) : 0
    return { entryCount, reentryCount, addonCount, entryFee, reentryFee, addonFee, prize, rank, buyin, cost, reward, roi }
  }

  const shareTournamentCard = async (item: any) => {
    setSharingCard(true)
    try {
      const { rank, buyin, prize, roi } = computeStats(item)
      const blob = await generateTournamentCard({
        tournamentName: item.tournamentName ?? '',
        storeName: item.storeName ?? '',
        dateStr: formatDateTime(item.startedAt?.seconds),
        rank: rank === '-' ? '-' : String(rank),
        buyin,
        prize,
        roi,
        playerName: playerInfo.name,
        rrRating: playerInfo.rrRating,
      })
      const file = new File([blob], 'rrpoker-tournament.png', { type: 'image/png' })
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${item.tournamentName ?? 'Tournament'} の結果`, text: '#RRPoker' })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a'); a.href = url; a.download = 'rrpoker-tournament.png'; a.click()
        URL.revokeObjectURL(url)
      }
    } catch {}
    finally { setSharingCard(false) }
  }

  return (
    <main className="min-h-screen pb-12">
      <style>{`
        @keyframes slideUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
        @keyframes fadeIn  { from { opacity:0; } to { opacity:1; } }
        @keyframes sheetUp { from { transform:translateY(100%); opacity:0; } to { transform:translateY(0); opacity:1; } }
        @keyframes spin { to { transform:rotate(360deg); } }
        .animate-slideUp { animation: slideUp 0.3s ease-out; }
        .animate-fadeIn  { animation: fadeIn 0.4s ease-out; }
        .tour-sheet { animation: sheetUp .38s cubic-bezier(.22,1,.36,1) both; }
        .tour-card-tap { display: block; width: 100%; text-align: left; border: 0; font-family: inherit; cursor: pointer; transition: transform .15s; }
        .tour-card-tap:active { transform: scale(0.98); }
      `}</style>

      <div className="pc-page page-w gutter mx-auto">
        <PageHead title="Tournament History" />

        {/* サマリー */}
        {history.length > 0 && (
          <div className="section-card mb-6 animate-slideUp">
            <div className="mb-4 flex items-center gap-2">
              <FiTrendingUp className="text-[var(--accent-ink)]" size={18} />
              <p className="text-[14px] font-semibold text-label">サマリー</p>
            </div>
            <div className="k-stats">
              {[
                { label: '参加数', value: history.length },
                { label: 'インマネ回数', value: history.filter(h => h.rank && h.rank !== "-").length },
                { label: 'インマネ率', value: `${Math.round((history.filter(h => h.rank && h.rank !== "-").length / history.length) * 100)}%` },
              ].map(st => (
                <div key={st.label}>
                  <p className="k-stat-l">{st.label}</p>
                  <p className="k-stat-v is-lg">{st.value}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* History List */}
        <div className="space-y-4">
          {history.map((item, index) => {
            const { entryCount, reentryCount, addonCount, entryFee, reentryFee, addonFee, prize, rank, buyin, cost, reward, roi } = computeStats(item)

            return (
              <button type="button" key={item.id}
                className="section-card animate-fadeIn tour-card-tap"
                style={{ animationDelay: `${Math.min(index, 8) * 0.05}s` }}
                onClick={() => setSelectedItem(item)}>

                <span className="flex items-start gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="mb-1 block text-[15px] font-semibold leading-tight text-label">{item.tournamentName ?? ""}</span>
                    <span className="block text-[11px] text-label2">{formatDateTime(item.startedAt?.seconds)} • {item.storeName ?? ""}</span>
                  </span>
                  {rank !== "-" && (
                    <span className={`k-rank is-${rank}`} style={{ width: 'auto', minWidth: 40, height: 28, padding: '0 8px', borderRadius: 14 }}>{rank}位</span>
                  )}
                </span>

                <span className="k-stats mt-4" style={{ ['--n' as string]: 2 } as React.CSSProperties}>
                  <span>
                    <span className="k-stat-l block">獲得チップ</span>
                    <span className="k-stat-v is-lg block">{rank !== "-" ? prize.toLocaleString() : "-"}</span>
                  </span>
                  <span>
                    <span className="k-stat-l block">ROI</span>
                    <span className={`k-stat-v is-lg block ${reward > cost ? "net-positive" : reward < cost ? "net-negative" : "net-neutral"}`} style={{ color: reward > cost ? '#1E7B34' : reward < cost ? '#C62828' : undefined }}>
                      {cost > 0 ? `${roi.toFixed(1)}%` : "-"}
                    </span>
                  </span>
                </span>

                <span className="mt-4 block" style={{ borderTop: '1px solid var(--hairline)', paddingTop: 4 }}>
                  {entryCount > 0 && <span className="k-kv" style={{ border: 0, padding: '4px 0', fontSize: 12 }}><span>Entry</span><span>{entryFee} × {entryCount}回</span></span>}
                  {reentryCount > 0 && <span className="k-kv" style={{ border: 0, padding: '4px 0', fontSize: 12 }}><span>Re-entry</span><span>{reentryFee} × {reentryCount}回</span></span>}
                  {addonCount > 0 && <span className="k-kv" style={{ border: 0, padding: '4px 0', fontSize: 12 }}><span>Add-on</span><span>{addonFee} × {addonCount}回</span></span>}
                  <span className="k-kv" style={{ border: 0, padding: '4px 0', color: 'var(--label)', fontWeight: 600 }}><span>合計出費</span><span>{buyin.toLocaleString()}</span></span>
                </span>

                <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-label2">
                  <span>Cost: <b className="tech-num text-label">{cost.toFixed(1)}</b></span>
                  <span>Reward: <b className="tech-num text-label">{reward.toFixed(1)}</b></span>
                  <span className="ml-auto text-label3">タップで詳細 →</span>
                </span>
              </button>
            )
          })}

          {history.length === 0 && (
            <div className="rr-empty animate-fadeIn">
              <p className="term-comment mb-1 text-[15px] font-semibold text-label">トーナメント履歴がありません</p>
              <p className="text-[13px] text-label2">トーナメントに参加すると履歴が表示されます</p>
            </div>
          )}
        </div>
      </div>

      {/* ── トナメ詳細 + シェアシート ── */}
      {selectedItem && (() => {
        const { entryCount, reentryCount, addonCount, entryFee, reentryFee, addonFee, prize, rank, buyin, cost, reward } = computeStats(selectedItem)
        const roi = cost > 0 ? ((reward - cost) / cost * 100) : 0
        const isITM = rank !== '-' && rank !== ''
        return (
          <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
            onClick={() => setSelectedItem(null)}>
            <div ref={detailSheetDrag} className="tour-sheet" style={{ background: 'var(--paper)', borderRadius: '28px 28px 0 0', width: '100%', maxWidth: 480, padding: '16px clamp(16px, 5vw, 24px) calc(24px + env(safe-area-inset-bottom, 0px))', maxHeight: '88dvh', overflowY: 'auto' }}
              onClick={e => e.stopPropagation()}>
              <div style={{ width: 36, height: 4, borderRadius: 2, background: 'rgba(58,50,16,0.18)', margin: '0 auto 24px' }} />

              {/* Sheet header */}
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 18, fontWeight: 700, color: '#1C1C1E', lineHeight: 1.3, marginBottom: 4 }}>{selectedItem.tournamentName ?? ""}</p>
                  <p style={{ fontSize: 12, color: 'var(--label3)' }}>{formatDateTime(selectedItem.startedAt?.seconds)} · {selectedItem.storeName ?? ""}</p>
                </div>
                {isITM && (
                  <span className={`k-rank is-${rank}`} style={{ marginLeft: 16, width: 'auto', minWidth: 48, height: 32, padding: '0 12px', borderRadius: 16, fontSize: 15 }}>{rank}位</span>
                )}
              </div>

              <div className="k-stats mb-4" style={{ ['--n' as string]: 2 } as React.CSSProperties}>
                <div>
                  <p className="k-stat-l">獲得チップ</p>
                  <p className="k-stat-v is-lg">{isITM ? prize.toLocaleString() : '-'}</p>
                </div>
                <div>
                  <p className="k-stat-l">ROI</p>
                  <p className="k-stat-v is-lg" style={{ color: roi > 0 ? '#1E7B34' : roi < 0 ? '#C62828' : 'var(--label3)' }}>
                    {cost > 0 ? `${roi >= 0 ? '+' : ''}${roi.toFixed(1)}%` : '-'}
                  </p>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--hairline)', paddingTop: 16, marginBottom: 24 }}>
                <p className="tech-label tech-label-bracket" style={{ fontSize: 11, color: 'var(--label3)', marginBottom: 4 }}>Buy-in 内訳</p>
                {entryCount > 0 && <p className="k-kv"><span>Entry</span><span>{entryFee.toLocaleString()} × {entryCount}回</span></p>}
                {reentryCount > 0 && <p className="k-kv"><span>Re-entry</span><span>{reentryFee.toLocaleString()} × {reentryCount}回</span></p>}
                {addonCount > 0 && <p className="k-kv"><span>Add-on</span><span>{addonFee.toLocaleString()} × {addonCount}回</span></p>}
                <p className="k-kv" style={{ color: 'var(--label)', fontWeight: 700 }}><span>合計出費</span><span>{buyin.toLocaleString()}</span></p>
                <p className="k-kv"><span>Cost</span><span>{cost.toFixed(2)}</span></p>
                <p className="k-kv"><span>Reward</span><span>{reward.toFixed(2)}</span></p>
              </div>

              {/* Share button */}
              <button type="button" onClick={() => shareTournamentCard(selectedItem)} disabled={sharingCard}
                className="rr-btn is-solid is-block min-h-[48px]">
                {sharingCard
                  ? <Loader size={24} light />
                  : <FiShare2 size={17} />
                }
                {sharingCard ? '生成中...' : 'この結果をシェア'}
              </button>
            </div>
          </div>
        )
      })()}
    </main>
  )
}

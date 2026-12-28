"use client"

import { Check, ChevronsUpDown, Gift, Plus } from "lucide-react"
import AppleSheet from "@/components/AppleSheet"
import ConfirmDialog from "@/components/ConfirmDialog"
import PlayerAvatar from "@/components/PlayerAvatar"
import Loader from "@/components/Loader"
import { useEffect, useMemo, useState } from "react"
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore"
import { auth, db } from "@/lib/firebase"
import ChipDisclaimer from "@/components/ChipDisclaimer"


type Props = {
  tournamentId: string
  storeId: string | null
  balanceGroupId?: string
  chipUnit?: string
  chipUnitBefore?: boolean
  onClose: () => void
  /** 全画面のタイマーの上に出すときは大きくする */
  zIndex?: number
}

type Participant = {
  id: string
  name?: string
  iconUrl?: string
  /** 仮プレイヤー(入賞者に選べる。残高・取引・RR は付けない。2026-11-09) */
  isTemp?: boolean
}

type Row = {
  rank: number
  playerId: string
  amount: string
  text: string
  showText: boolean
}

function fmtChip(amount: number, unit?: string, before?: boolean): string {
  if (!unit) return amount.toLocaleString()
  return before ? `${unit}${amount.toLocaleString()}` : `${amount.toLocaleString()}${unit}`
}

export default function PrizeDistributeModal({ tournamentId, storeId, balanceGroupId, chipUnit, chipUnitBefore, onClose, zIndex = 400 }: Props) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [participants, setParticipants] = useState<Participant[]>([])
  // 入賞者を選ぶ欄を開いている行(1 つだけ)
  const [pickerRow, setPickerRow] = useState<number | null>(null)

  const [entryFee, setEntryFee] = useState(0)
  const [reentryFee, setReentryFee] = useState(0)
  const [addonFee, setAddonFee] = useState(0)
  const [totalEntry, setTotalEntry] = useState(0)
  const [totalReentry, setTotalReentry] = useState(0)
  const [totalAddon, setTotalAddon] = useState(0)
  const [status, setStatus] = useState<string>("active")
  const [comment, setComment] = useState("")

  const [rows, setRows] = useState<Row[]>([
  { rank: 1, playerId: "", amount: "", text: "", showText: false },
  { rank: 2, playerId: "", amount: "", text: "", showText: false },
  { rank: 3, playerId: "", amount: "", text: "", showText: false },
])

  // PRIZE POOL は入力した賞金の合計(2026-11-09)。以前は「参加費 × エントリー数」(集まった参加費)を出していて、
  // 賞金の合計と合わなかった。タイマー画面の PRIZE POOL(prizePool の合計)とも同じにそろえる
  const totalPrize = useMemo(() => rows.reduce((sum, r) => {
    const n = Number(r.amount)
    return sum + (Number.isFinite(n) && n > 0 ? n : 0)
  }, 0), [rows])

  useEffect(() => {
    const run = async () => {
      if (!storeId || !tournamentId) {
        setLoading(false)
        return
      }
      setLoading(true)
      setError("")
      try {
        const tournamentRef = doc(db, "stores", storeId, "tournaments", tournamentId)
        const tSnap = await getDoc(tournamentRef)
        if (tSnap.exists()) {
           const d: any = tSnap.data()
            setComment(d.comment ?? "")

          if (d.prizePool) {

const restoredRows = Object.entries(d.prizePool)
  .map(([rank, val]: any) => {
    if (typeof val === "number") {
      return {
        rank: Number(rank),
        playerId: "",
        amount: String(val),
        text: "",
        showText: false
      }
    } else {
      return {
        rank: Number(rank),
        playerId: val.playerId ?? "",   // ← 保存した playerId を復元
        amount: String(val.amount ?? ""),
        text: val.text ?? "",
        showText: Boolean(val.text)
      }
    }
  })
  .sort((a, b) => a.rank - b.rank)

const base = [1, 2, 3].map(rank => {
  const found = restoredRows.find(r => r.rank === rank)
  return found ?? {
    rank,
    playerId: "",
    amount: "",
    text: "",
    showText: false
  }
})

const extra = restoredRows.filter(r => r.rank > 3)

setRows([...base, ...extra])

}


          setEntryFee(Number(d.entryFee ?? 0))
          setReentryFee(Number(d.reentryFee ?? 0))
          setAddonFee(Number(d.addonFee ?? 0))
          setTotalEntry(Number(d.totalEntry ?? 0))
          setTotalReentry(Number(d.totalReentry ?? 0))
          setTotalAddon(Number(d.totalAddon ?? 0))
          setStatus(String(d.status ?? "active"))
        }

        // 参加者（entries に doc がある userId）
        const entriesRef = collection(db, "stores", storeId, "tournaments", tournamentId, "entries")
        const entriesSnap = await getDocs(entriesRef)

        
  
        const tournamentSnap = await getDoc(tournamentRef)
        const tournamentData: any = tournamentSnap.data()

        const tournamentName = tournamentData?.name ?? ""
        const startedAt = tournamentData?.startedAt ?? null

        const entryFeeValue = Number(tournamentData?.entryFee ?? 0)
        const reentryFeeValue = Number(tournamentData?.reentryFee ?? 0)
        const addonFeeValue = Number(tournamentData?.addonFee ?? 0)

        const storeRef = doc(db, "stores", storeId)
        const storeSnap = await getDoc(storeRef)
        const storeData: any = storeSnap.data()

        const storeName = storeData?.name ?? ""
        
        

// 入賞者の候補は、この大会でエントリーかリエントリーを 1 回以上した人だけ(2026-11-09)。仮プレイヤーも選べる
// (仮プレイヤーには確定のとき残高・取引・RR を付けない。下の確定処理と lib/rrRating.server.ts で飛ばしている)
// 名前は同時に読む(以前は 1 人ずつ順番に読んでいた)
const targets = entriesSnap.docs.filter(d => {
  const e = d.data()
  return ((e.entryCount ?? 0) + (e.reentryCount ?? 0)) > 0
})
const users = await Promise.all(targets.map(d => d.id.startsWith("temp_") ? null : getDoc(doc(db, "users", d.id)).catch(() => null)))
const list: Participant[] = targets.map((d, i) => {
  const ud: any = users[i]?.data()
  const isTemp = d.id.startsWith("temp_")
  return { id: d.id, name: ud?.name || d.data().name || "名前なし", iconUrl: isTemp ? undefined : ud?.iconUrl, isTemp }
}).sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "ja"))

setParticipants(list)




      } catch (e) {
        setError("初期読み込みに失敗しました")
      }
      setLoading(false)
    }
    run()
  }, [storeId, tournamentId])

  const addRow = () => {
  setRows(prev => [...prev, {
    rank: prev.length + 1,
    playerId: "",
    amount: "",
    text: "",
    showText: false
  }])
}

  const validate = (): string | null => {
    // マイナス禁止 & 数値チェック
    for (const r of rows) {
      if (r.amount === "") continue
      const n = Number(r.amount)
      if (!Number.isFinite(n)) return "入力が数値ではありません"
      if (n < 0) return "マイナスは入力できません"
    }
    // 重複選択禁止（空は除外）
    const chosen = rows.map(r => r.playerId).filter(Boolean)
    const set = new Set(chosen)
    if (set.size !== chosen.length) return "同じプレイヤーを複数行で選択できません"
    return null
  }

  async function saveDraft(){
  if (!storeId || !tournamentId) return

  const v = validate()
  if (v) {
    setError(v)
    return
  }

  const tournamentRef = doc(db, "stores", storeId, "tournaments", tournamentId)

  const prizePool: Record<string, any> = {}

rows.forEach(r => {
  // playerId が選択されている場合も保存対象にする（下書き保存でプレイヤー情報を保持）
  if (r.amount !== "" || r.text !== "" || r.playerId !== "") {
    prizePool[String(r.rank)] = {
      amount: r.amount === "" ? 0 : Number(r.amount),
      text: r.text ?? "",
      playerId: r.playerId   // ← playerId を DB に保存
    }
  }
})

  try {

await updateDoc(tournamentRef, {
  prizePool: prizePool,
  comment: comment
})



  } catch (e) {
    console.error(e)
    setError("下書き保存に失敗しました")
  }
}

  const submitFinish = async () => {
    if (!storeId || !tournamentId) return
    if (status === "finished") {
      setError("終了したトナメは編集できません")
      return
    }
    const v = validate()
    if (v) {
      setError(v)
      return
    }

    // --- ここから置換 ---
    const pMap: Record<string, string | undefined> = {}
    participants.forEach(p => { pMap[p.id] = p.name })

    const payouts = rows
      .map(r => ({
        rank: r.rank,
        playerId: r.playerId,
        playerName: r.playerId ? (pMap[r.playerId] ?? null) : null,
        amount: r.amount === "" ? 0 : Number(r.amount),
      }))
      .filter(x => x.playerId && x.amount > 0)
    // --- ここまで置換 ---

    setSubmitting(true)
    setError("")
    try {

      const entriesRef = collection(db, "stores", storeId, "tournaments", tournamentId, "entries")
      const entriesSnap = await getDocs(entriesRef)

      const tournamentRef = doc(db,"stores",storeId,"tournaments",tournamentId)
      const tournamentSnap = await getDoc(tournamentRef)
      const tournamentData:any = tournamentSnap.data()

      const tournamentName = tournamentData?.name ?? ""
      const startedAt = tournamentData?.startedAt ?? null

      const entryFeeValue = Number(tournamentData?.entryFee ?? 0)
      const reentryFeeValue = Number(tournamentData?.reentryFee ?? 0)
      const addonFeeValue = Number(tournamentData?.addonFee ?? 0)

      const storeRef = doc(db,"stores",storeId)
      const storeSnap = await getDoc(storeRef)
      const storeData:any = storeSnap.data()

      const storeName = storeData?.name ?? ""

   
 

      // tournamentHistory 保存
      for (const d of entriesSnap.docs) {
            const userId = d.id
            const entry = d.data()
            if (userId.startsWith("temp_")) continue

            const entryCount = entry.entryCount ?? 0
            const reentryCount = entry.reentryCount ?? 0
            const addonCount = entry.addonCount ?? 0

            if (entryCount + reentryCount + addonCount === 0) {
  continue
}

    


            const payout = payouts.find(p => p.playerId === userId)

            const reward = payout ? payout.amount : 0
            const rank = payout ? payout.rank : "-"
            const inTheMoney = reward > 0

            const historyRef = doc(db, "users", userId, "tournamentHistory", tournamentId)

          

            await setDoc(historyRef, {

              tournamentId: tournamentId,

              storeId: storeId,
              storeName: storeName,

              tournamentName: tournamentName,

         
             startedAt: startedAt,

              entryCount: entryCount,
              reentryCount: reentryCount,
              addonCount: addonCount,

              entryFee: entryFeeValue,
              reentryFee: reentryFeeValue,
              addonFee: addonFeeValue,

              prize: reward,
              rank: rank

            })

          }


for (const p of payouts) {

  // 仮プレイヤーはスキップ
  if (p.playerId.startsWith("temp_")) continue

  const balRef = doc(db, "users", p.playerId, "storeBalances", balanceGroupId ?? storeId!)

  await setDoc(
    balRef,
    {
      storeId,
      balance: increment(p.amount),
      netGain: increment(p.amount),
    },
    { merge: true }
  )
}

for (const p of payouts) {

  if (p.playerId.startsWith("temp_")) continue

  await setDoc(doc(collection(db, "transactions")), {
    storeId,
    playerId: p.playerId,
    playerName: p.playerName ?? null,
    amount: p.amount,
    direction: "add",
    type: "tournament_payout",
    tournamentId: tournamentId,
    createdAt: serverTimestamp(),
  })
}

      // 2) トナメを finished にして履歴保存（doc直下配列）

      await updateDoc(tournamentRef, {
        status: "finished",
        finishedAt: serverTimestamp(),
        payouts: payouts, // 履歴
        totalPrize: totalPrize, // 閲覧用（任意だが便利）
        rrPending: true, // RR Rating への足し込み待ち(サーバーが処理して false にする)
      })

      // ===== RR Rating 再計算(サーバー) =====
      // 成績の足し込みと全員の偏差値の計算は、サーバーがまとめて行う。
      // 失敗しても大会の終了自体は済んでいる。rrPending が立ったまま残るので、
      // 同じ大会であとから呼び直せば足し込まれる。
      try {
        const token = await auth.currentUser?.getIdToken()
        const res = await fetch("/api/rr-rating/finalize", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token ?? ""}` },
          body: JSON.stringify({ storeId, tournamentId }),
        })
        if (!res.ok) console.error("RR Rating の更新に失敗しました", res.status)
      } catch (e) {
        console.error("RR Rating の更新に失敗しました", e)
      }

      onClose()
    } catch (e) {
      console.error(e)
      setError("終了処理に失敗しました")
    }
    setSubmitting(false)
  }

  return (<>
      <AppleSheet open locked={submitting}
        // × はそのまま閉じる。外側を押す・引き下げるは、書きかけを残してから閉じる
        onClose={why => { if (why === 'button' || loading) onClose(); else void (async () => { await saveDraft(); onClose() })() }} zIndex={zIndex} maxWidth={480} maxHeightVh={94} title="Pay Out"
        confirm={{ onClick: async () => { await saveDraft(); onClose() } }}
        footer={<>
          <ChipDisclaimer className="text-center" />
          <button className="a-cap is-main" type="button" disabled={submitting}
            onClick={() => { const v = validate(); if (v) { setError(v); return } setConfirmOpen(true) }}>Pay Out</button>
        </>}>
          {loading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "48px 0" }}><Loader /></div>
          ) : (
            <>
              <div style={{ padding: '0 4px 20px', textAlign: 'center' }}>
                <p className="tech-label" style={{ fontSize: 11, color: 'var(--label3)' }}>Prize Pool</p>
                <p className="tech-num" style={{ fontSize: 38, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.2, color: 'var(--label)' }}>{fmtChip(totalPrize, chipUnit, chipUnitBefore)}</p>
              </div>

              {/* 順位行(1 行に順位・入賞者・金額・景品の切り替え。2026-11-09) */}
              <div className="f-group">
                {rows.map((r, idx) => (
                  <div key={idx} style={{ padding: '4px 4px 4px 12px', borderTop: idx ? '1px solid var(--hairline)' : 'none' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={`k-rank is-${r.rank}`}>{r.rank}</span>
                      <PlayerPicker
                        participants={participants}
                        value={r.playerId}
                        taken={rows.filter((_, i) => i !== idx).map(x => x.playerId).filter(Boolean)}
                        open={pickerRow === idx}
                        onOpen={() => setPickerRow(pickerRow === idx ? null : idx)}
                        onPick={id => { setRows(prev => prev.map((x, i) => i === idx ? { ...x, playerId: id } : x)); setPickerRow(null) }}
                      />
                      <input
                        value={r.amount}
                        onChange={e => setRows(prev => prev.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))}
                        placeholder="金額" inputMode="numeric" aria-label={`${r.rank}位の金額`}
                        className="tech-num" style={{ width: 92, flexShrink: 0, textAlign: 'right', fontWeight: 600 }}
                      />
                      <button
                        onClick={() => setRows(prev => prev.map((x, i) => i === idx ? { ...x, showText: !x.showText } : x))}
                        aria-label="景品・メモを書く" aria-pressed={r.showText}
                        className="a-round" style={{ color: r.showText ? 'var(--accent-ink)' : 'var(--label3)' }}
                      ><Gift size={18} strokeWidth={2} aria-hidden style={{ margin: 'auto' }} /></button>
                    </div>
                    {pickerRow === idx && (
                      <PlayerPickerList participants={participants} taken={rows.filter((_, i) => i !== idx).map(x => x.playerId).filter(Boolean)} value={r.playerId}
                        onPick={id => { setRows(prev => prev.map((x, i) => i === idx ? { ...x, playerId: id } : x)); setPickerRow(null) }} />
                    )}
                    {r.showText && (
                      <input
                        value={r.text}
                        onChange={e => setRows(prev => prev.map((x, i) => i === idx ? { ...x, text: e.target.value } : x))}
                        placeholder="景品・メモ"
                        aria-label={`${r.rank}位の景品・メモ`} style={{ width: '100%', borderTop: '1px solid var(--hairline)' }}
                      />
                    )}
                  </div>
                ))}
              </div>

              {/* 追加ボタン */}
              <div className="f-group" style={{ marginTop: 8 }}>
                <button type="button" className="f-row is-main is-center" onClick={addRow} disabled={submitting}><Plus size={18} strokeWidth={2.2} aria-hidden />入賞者を追加</button>
              </div>

              <p className="f-h">コメント</p>
              <div className="f-group">
                <div className="f-row is-stack" style={{ padding: '4px 16px' }}>
                  <textarea value={comment} onChange={e => setComment(e.target.value)} aria-label="コメント" placeholder="タイマー画面に表示" rows={2} style={{ resize: 'none' }} />
                </div>
              </div>

              {error && <p role="alert" style={{ color: '#C62828', fontSize: 13, fontWeight: 600, marginTop: 16, textAlign: 'center' }}>{error}</p>}
            </>
          )}
      </AppleSheet>
      <ConfirmDialog zIndex={zIndex + 2000} onClose={() => setConfirmOpen(false)} request={confirmOpen
        ? { title: 'プライズを配布しますか？', message: 'この操作は取り消せません', action: '実行', destructive: true, run: submitFinish } : null} />
  </>)
}

/** 入賞者の欄(押すと下に検索付きの一覧が開く。別の画面は重ねない) */
function PlayerPicker({ participants, value, open, onOpen }: {
  participants: Participant[]; value: string; taken: string[]; open: boolean; onOpen: () => void; onPick: (id: string) => void
}) {
  const sel = participants.find(p => p.id === value)
  return (
    <button type="button" onClick={onOpen} aria-expanded={open}
      style={{ flex: 1, minWidth: 0, minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', cursor: 'pointer', font: 'inherit', textAlign: 'left' }}>
      {sel && <PlayerAvatar src={sel.iconUrl} size={26} />}
      <span style={{ minWidth: 0, fontSize: 14, fontWeight: sel ? 700 : 500, color: sel ? '#1C1C1E' : 'var(--label2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {sel ? sel.name : value ? '(対象外のプレイヤー)' : 'プレイヤーを選択'}
      </span>
      {sel?.isTemp && <span className="tech-label" style={{ fontSize: 9, color: 'var(--accent-ink)' }}>TEMP</span>}
      <ChevronsUpDown size={14} aria-hidden className="f-chev" />
    </button>
  )
}

function PlayerPickerList({ participants, taken, value, onPick }: {
  participants: Participant[]; taken: string[]; value: string; onPick: (id: string) => void
}) {
  const [q, setQ] = useState('')
  const kw = q.trim().toLowerCase()
  const list = participants.filter(p => !kw || (p.name ?? '').toLowerCase().includes(kw))
  return (
    <div style={{ borderTop: '1px solid var(--hairline)', marginRight: 8 }}>
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="プレイヤー検索" aria-label="プレイヤー検索" style={{ width: '100%' }} />
      <div style={{ maxHeight: 264, overflowY: 'auto', margin: '0 -12px' }}>
        {value && <button type="button" className="f-row is-red" style={{ minHeight: 44, fontSize: 14 }} onClick={() => onPick('')}>選択を外す</button>}
        {list.length === 0 && <p className="f-empty" style={{ padding: '24px 16px' }}>エントリーしたプレイヤーが見つかりません</p>}
        {list.map(p => {
          const used = taken.includes(p.id)
          return (
            <button key={p.id} type="button" disabled={used} onClick={() => onPick(p.id)} className="f-row" aria-pressed={p.id === value}
              style={{ minHeight: 44, fontSize: 14, opacity: used ? 0.45 : 1 }}>
              <PlayerAvatar src={p.iconUrl} size={26} />
              <span className="f-l" style={{ fontWeight: p.id === value ? 700 : 400 }}>{p.name}</span>
              {p.isTemp && <span className="tech-label" style={{ fontSize: 9, color: 'var(--accent-ink)' }}>TEMP</span>}
              {used && <span className="f-v" style={{ fontSize: 12 }}>選択済み</span>}
              {p.id === value && <Check size={17} strokeWidth={2.4} color="var(--accent-ink)" aria-hidden />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

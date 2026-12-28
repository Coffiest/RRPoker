"use client"

import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pause, Play } from 'lucide-react'
import StepButton from "@/components/StepButton"
import Loader from "@/components/Loader"
import AppleSheet from "@/components/AppleSheet"
import AppleDialog from "@/components/AppleDialog"
import ConfirmDialog from "@/components/ConfirmDialog"
import { RingButton } from "@/components/BackButton"
import { useMemo, useState, useEffect } from "react"
import { db } from "@/lib/firebase"
import { addDoc, collection, deleteDoc, doc, getDocs, query, serverTimestamp, where } from "firebase/firestore"
import { FiX, FiShare2, FiTrash2 } from "react-icons/fi"
import { PlayingCard } from "@/components/PlayingCard"
import HandTable, { actionBadge, type HandSeatView } from "@/components/HandTable"
import { buildHandReplay } from "@/lib/handReplay"

// ── Constants ──────────────────────────────────────────────────────────────
const HAND_RANKS = ["A","K","Q","J","T","9","8","7","6","5","4","3","2"]
const HAND_SUITS = ["s","h","d","c"]
const HT_ALL_POS = ["UTG","UTG+1","UTG+2","MP","LJ","HJ","CO","BTN","SB","BB"]
const HT_STREET_ORDER = ["preflop","flop","turn","river"] as const
const ACT_JP: Record<string,string> = {
  fold:"fold", check:"check", call:"call", bet:"bet", raise:"raise", allin:"All-in",
}
const CLR = {
  bg:      "#FCF7DD",
  white:   "var(--paper)",
  surface: "#F6F1DE",
  border:  "#E6E0C8",
  gold:    "#F2A900",
  goldDk:  "var(--accent-ink)",
  ink:     "var(--label)",
  gray2:   "var(--label2)",
  gray3:   "var(--label3)",
  red:     "#C62828",
}

// ── Pure helpers ────────────────────────────────────────────────────────────
function htGetPositions(n: number): string[] {
  if (n === 2) return ["BTN","BB"]
  return HT_ALL_POS.slice(10 - n)
}

function computeOrder(
  street: "preflop"|"flop"|"turn"|"river",
  positions: string[],
  folded: Set<string>
): string[] {
  const active = positions.filter(p => !folded.has(p))
  if (!active.length) return []
  if (street === "preflop") return active
  const si = positions.indexOf("SB")
  const ordered = [...positions.slice(si >= 0 ? si : 0), ...positions.slice(0, si >= 0 ? si : 0)]
  return ordered.filter(p => active.includes(p))
}

function fmtDate(s?: number) {
  if (!s) return ""
  return new Date(s * 1000).toLocaleDateString("ja-JP", { month:"numeric", day:"numeric" })
}

// ── Types ───────────────────────────────────────────────────────────────────
type HAction  = { street:string; position:string; action:string; amount?:number }
type HandRec  = {
  id:string; title:string; heroPosition:string; heroCards:string[]; note:string
  notes?:Record<string,string>; createdAt?:{seconds?:number}
  board?:{flop:string[]|null;turn:string|null;river:string|null}
  actions?:HAction[]; villainCards?:Record<string,string[]>
  playerPositions?:string[]
}
interface Props { userId:string|null; creatorName:string }

// ── Mini card ────────────────────────────────────────────────────────────────
function MiniCard({ card }: { card:string }) {
  return <PlayingCard card={card} height={28}/>
}

// ── Component ────────────────────────────────────────────────────────────────
export default function HandHistoryModal({ userId, creatorName }: Props) {
  // 下から出る画面を指で下に引いて閉じられるように(見た目は元のまま)
  const [isOpen,  setIsOpen]  = useState(false)
  const [view,    setView]    = useState<"record"|"history">("record")

  // record state
  const [htCount,   setHtCount]   = useState(6)
  const [htStreet,  setHtStreet]  = useState<"preflop"|"flop"|"turn"|"river">("preflop")
  const [htBoard,   setHtBoard]   = useState<(string|null)[]>([null,null,null,null,null])
  const [htCards,   setHtCards]   = useState<Record<string,(string|null)[]>>({})
  const [htActions, setHtActions] = useState<HAction[]>([])
  const [htQueue,   setHtQueue]   = useState<string[]>([])
  const [htSeat,    setHtSeat]    = useState<string|null>(null)
  const [htHero,    setHtHero]    = useState<string|null>(null)
  const [htAnte,       setHtAnte]       = useState(true)
  const [htActType,    setHtActType]    = useState("")
  const [htActAmt,     setHtActAmt]     = useState("")
  const [htPick,       setHtPick]       = useState<string|null>(null)
  const [htTitle,      setHtTitle]      = useState("")
  const [htNotes,      setHtNotes]      = useState<Record<string,string>>({})
  const [htSaving,     setHtSaving]     = useState(false)
  const [htSavedId,    setHtSavedId]    = useState<string|null>(null)
  const [showTitlePopup, setShowTitlePopup] = useState(false)
  const [showNoteInput,  setShowNoteInput]  = useState<string|null>(null)

  // history state
  const [history,      setHistory]      = useState<HandRec[]>([])
  const [histLoading,  setHistLoading]  = useState(false)
  const [histError,    setHistError]    = useState<string|null>(null)
  const [delConfirmId,   setDelConfirmId]   = useState<string|null>(null)
  const [expandedHandId, setExpandedHandId] = useState<string|null>(null)
  const [viewingHand,    setViewingHand]    = useState<HandRec|null>(null)
  const [replayStep,     setReplayStep]     = useState(0)
  const [replayPlaying,  setReplayPlaying]  = useState(false)

  // ITM calculator state
  const [itmOpen,      setItmOpen]      = useState(false)
  const [itmRemaining, setItmRemaining] = useState("")
  const [itmSpots,     setItmSpots]     = useState("")
  const [itmMyChips,   setItmMyChips]   = useState("")
  const [itmAvgStack,  setItmAvgStack]  = useState("")

  const itmResult = useMemo(() => {
    const remaining = Number(itmRemaining)
    const spots     = Number(itmSpots)
    const myChips   = Number(itmMyChips)
    const avgStack  = Number(itmAvgStack)
    if (!remaining || !spots || !myChips || !avgStack) return null

    const totalChips = avgStack * remaining
    const chipRatio  = (myChips / totalChips) * 100
    const avgRatio   = myChips / avgStack

    // All-ITM edge case
    if (spots >= remaining) return { probability: 100, chipRatio, avgStack, avgRatio }

    // Malmuth-Harville ICM (equal-opponents assumption)
    // P(i at position p) = C(n-1,p-1) * s * q^(p-1) / Π_{k=0}^{p-1}(1-k*q)
    const s = myChips / totalChips
    const q = (1 - s) / (remaining - 1)
    let itmProb   = 0
    let coeffProd = 1
    let denomProd = 1
    let qPow      = 1
    for (let p = 1; p <= spots; p++) {
      denomProd *= (1 - (p - 1) * q)
      itmProb   += (coeffProd * s * qPow) / denomProd
      coeffProd *= (remaining - p)
      qPow      *= q
    }

    return { probability: Math.min(itmProb, 1) * 100, chipRatio, avgStack, avgRatio }
  }, [itmRemaining, itmSpots, itmMyChips, itmAvgStack])

  const positions = useMemo(() => htGetPositions(htCount), [htCount])


  // Derived fold sets
  const permFolded = useMemo(() => {
    const ci = HT_STREET_ORDER.indexOf(htStreet)
    const s  = new Set<string>()
    for (let i = 0; i < ci; i++) {
      const st   = HT_STREET_ORDER[i]
      const acts = htActions.filter(a => a.street === st)
      positions.forEach(p => {
        if (s.has(p)) return
        if (acts.some(a => a.position===p && a.action==="fold")) s.add(p)
        else if (!acts.some(a => a.position===p)) s.add(p)
      })
    }
    return s
  }, [htActions, htStreet, positions])

  const currFolded = useMemo(() => {
    const s = new Set<string>()
    htActions.filter(a => a.street===htStreet && a.action==="fold").forEach(a => s.add(a.position))
    return s
  }, [htActions, htStreet])

  const allFolded  = useMemo(() => new Set([...permFolded, ...currFolded]), [permFolded, currFolded])

  const pot = useMemo(() => {
    const base = htAnte ? 2.5 : 1.5
    return htActions.reduce((s,a) => s + (a.amount??0), base)
  }, [htActions, htAnte])

  const usedCards = useMemo(() => {
    const s = new Set<string>()
    htBoard.forEach(c => { if (c) s.add(c) })
    Object.values(htCards).forEach(cs => cs.forEach(c => { if (c) s.add(c) }))
    return s
  }, [htBoard, htCards])

  const hasBet     = htActions.some(a => a.street===htStreet && (a.action==="bet"||a.action==="raise"||a.action==="allin"))
  const acts       = (htStreet==="preflop"||hasBet) ? ["fold","call","raise","allin"] : ["check","bet","allin"]

  // Queue management
  const buildQueue = (street: "preflop"|"flop"|"turn"|"river", actions: HAction[], pos: string[]) => {
    const si = HT_STREET_ORDER.indexOf(street)
    const pf = new Set<string>()
    for (let i = 0; i < si; i++) {
      const st = HT_STREET_ORDER[i]; const sActs = actions.filter(a => a.street===st)
      pos.forEach(p => {
        if (pf.has(p)) return
        if (sActs.some(a => a.position===p && a.action==="fold")) pf.add(p)
        else if (!sActs.some(a => a.position===p)) pf.add(p)
      })
    }
    const cf = new Set<string>()
    actions.filter(a => a.street===street && a.action==="fold").forEach(a => cf.add(a.position))
    const q = computeOrder(street, pos, new Set([...pf, ...cf]))
    setHtQueue(q); setHtSeat(q[0]??null); setHtActType(""); setHtActAmt("")
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (isOpen) buildQueue(htStreet, htActions, positions) }, [positions])

  // Listen for tool events dispatched from PlayerBottomNav
  useEffect(() => {
    const onItm = () => setItmOpen(true)
    const onHandRecord = () => { reset(); setView("record"); setIsOpen(true) }
    window.addEventListener('rrpoker:tool:itm', onItm)
    window.addEventListener('rrpoker:tool:hand-record', onHandRecord)
    // PC のサイドバーで、ツールの無い画面から押されたときは、ホームへ移ってから開く。
    try {
      const pending = sessionStorage.getItem('rrpoker.pendingTool')
      if (pending) {
        sessionStorage.removeItem('rrpoker.pendingTool')
        if (pending === 'rrpoker:tool:itm') onItm()
        else if (pending === 'rrpoker:tool:hand-record') onHandRecord()
      }
    } catch {}
    return () => {
      window.removeEventListener('rrpoker:tool:itm', onItm)
      window.removeEventListener('rrpoker:tool:hand-record', onHandRecord)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    const dp = htGetPositions(6); const iq = computeOrder("preflop", dp, new Set())
    setHtCount(6); setHtStreet("preflop"); setHtBoard([null,null,null,null,null])
    setHtCards({}); setHtActions([]); setHtQueue(iq); setHtSeat(iq[0]??null)
    setHtHero(null); setHtAnte(true); setHtActType(""); setHtActAmt(""); setHtPick(null)
    setHtTitle(""); setHtNotes({}); setHtSaving(false); setHtSavedId(null)
    setShowTitlePopup(false); setShowNoteInput(null)
  }

  const goStreet = (s: "preflop"|"flop"|"turn"|"river") => { setHtStreet(s); buildQueue(s, htActions, positions) }

  // Auto-advance to next street when action queue empties
  useEffect(() => {
    if (!isOpen || htQueue.length > 0) return
    if (!htActions.some(a => a.street === htStreet)) return
    if (htStreet === "river") return
    const nextMap = { preflop: "flop", flop: "turn", turn: "river" } as const
    const next = nextMap[htStreet as "preflop"|"flop"|"turn"]
    if (!next) return
    const timer = setTimeout(() => {
      setHtStreet(next); buildQueue(next, htActions, positions)
      if (next === "flop") setHtPick("b|0")
      else if (next === "turn" && !htBoard[3]) setHtPick("b|3")
      else if (next === "river" && !htBoard[4]) setHtPick("b|4")
    }, 200)
    return () => clearTimeout(timer)
  }, [htQueue.length, htStreet, isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveClick = () => setShowTitlePopup(true)

  // Replay auto-advance
  useEffect(() => {
    if (!viewingHand || !replayPlaying) return
    const total = (viewingHand.actions ?? []).length
    if (replayStep >= total) { setReplayPlaying(false); return }
    const timer = setTimeout(() => setReplayStep(s => s + 1), 2000)
    return () => clearTimeout(timer)
  }, [viewingHand, replayPlaying, replayStep])

  const tapSeat = (pos: string) => {
    if (allFolded.has(pos)) return
    if (htSeat === pos) { setHtSeat(null); setHtActType(""); setHtActAmt(""); setShowNoteInput(null); return }

    const qIdx = htQueue.indexOf(pos)
    if (qIdx > 0) {
      const toFold = htQueue.slice(0, qIdx)
      const foldActs: HAction[] = toFold.map(p => ({ street: htStreet, position: p, action: "fold" as const }))
      const newActions = [
        ...htActions.filter(a => !(a.street === htStreet && toFold.includes(a.position))),
        ...foldActs,
      ]
      setHtActions(newActions)
      setHtQueue(htQueue.slice(qIdx))
    }

    setHtSeat(pos); setHtActType(""); setHtActAmt(""); setShowNoteInput(null)
  }

  const confirm = (forceActType?: string) => {
    const seat    = htSeat; if (!seat) return
    const actType = forceActType ?? htActType; if (!actType) return
    const sActs   = htActions.filter(a => a.street===htStreet)
    const maxBet  = sActs.reduce((m,a) => (a.amount!=null?Math.max(m,a.amount):m), 0)
    let amount: number|null = null
    if (actType==="call")                amount = Math.max(0, maxBet)
    else if (actType==="bet"||actType==="raise"||actType==="allin") { const v=Number(htActAmt); if (isNaN(v)||v<=0) return; amount=v }

    const newAct: HAction = { street:htStreet, position:seat, action:actType }
    if (amount!=null) newAct.amount = amount
    const newActions = [...htActions.filter(a => !(a.street===htStreet&&a.position===seat)), newAct]
    setHtActions(newActions)

    let nq: string[]
    if (actType==="fold") {
      const ncf = new Set(currFolded); ncf.add(seat)
      nq = htQueue.slice(1).filter(p => !new Set([...permFolded,...ncf]).has(p))
    } else if (actType==="bet"||actType==="raise") {
      const active = computeOrder(htStreet, positions, allFolded)
      const mi     = active.indexOf(seat)
      nq = [...active.slice(mi+1), ...active.slice(0,mi)]
    } else { nq = htQueue.slice(1) }

    setHtQueue(nq); setHtSeat(nq[0]??null); setHtActType(""); setHtActAmt("")
  }

  const save = async () => {
    if (!userId) return; setHtSaving(true)
    try {
      const heroPos   = htHero??positions[0]
      const heroCards = (htCards[heroPos]??[]).filter(Boolean) as string[]
      const villains: Record<string,string[]> = {}
      positions.forEach(p => { if (p===heroPos) return; const cs=htCards[p]; if (cs?.[0]&&cs?.[1]) villains[p]=[cs[0],cs[1]] })
      const boardFlop = htBoard.slice(0,3).every(c=>c) ? htBoard.slice(0,3) as string[] : null
      const streets: Array<"preflop"|"flop"|"turn"|"river"> = ["preflop"]
      if (boardFlop) streets.push("flop"); if (htBoard[3]) streets.push("turn"); if (htBoard[4]) streets.push("river")
      const foldedSoFar = new Set<string>()
      const allActs: Record<string,string|number>[] = []
      streets.forEach(st => {
        const sActs = htActions.filter(a => a.street===st)
        sActs.forEach(a => { const o: Record<string,string|number>={street:a.street,position:a.position,action:a.action}; if (a.amount!=null) o.amount=a.amount; allActs.push(o); if (a.action==="fold") foldedSoFar.add(a.position) })
        positions.forEach(p => { if (foldedSoFar.has(p)) return; if (!sActs.some(a=>a.position===p)){allActs.push({street:st,position:p,action:"fold"});foldedSoFar.add(p)} })
      })
      const ref = await addDoc(collection(db,"handHistories"),{
        creatorId:userId, creatorName, createdAt:serverTimestamp(),
        title:htTitle.trim()||"ハンドレビュー", stakes:{sb:0,bb:0},
        heroPosition:heroPos, playerPositions:positions, heroCards, villainCards:villains,
        board:{flop:boardFlop,turn:htBoard[3]??null,river:htBoard[4]??null},
        actions:allActs, notes:htNotes,
      })
      setHtSavedId(ref.id)
    } catch (e){console.error(e)} finally {setHtSaving(false)}
  }

  const share = async (id:string,title:string) => {
    const url=`${window.location.origin}/hand/${id}`
    if (navigator.share){try{await navigator.share({title:title||"ハンドレビュー",url})}catch{}}
    else {try{await navigator.clipboard.writeText(url)}catch{}}
  }

  const delHand = async (id:string) => {
    try{await deleteDoc(doc(db,"handHistories",id))}catch{}
    setHistory(prev=>prev.filter(h=>h.id!==id)); setDelConfirmId(null)
  }

  useEffect(() => {
    if (view!=="history"||!userId||!isOpen) return
    setHistLoading(true); setHistError(null)
    getDocs(query(collection(db,"handHistories"),where("creatorId","==",userId)))
      .then(snap => {
        const list = snap.docs.map(d=>({id:d.id,...d.data()} as HandRec))
        list.sort((a,b)=>(b.createdAt?.seconds??0)-(a.createdAt?.seconds??0))
        setHistory(list)
      })
      .catch(e=>{ setHistError(String(e?.message??e)) })
      .finally(()=>setHistLoading(false))
  }, [view,userId,isOpen])

  const setCard = (target:string, card:string|null) => {
    const p=target.split("|")
    if (p[0]==="b"){const i=Number(p[1]);setHtBoard(prev=>{const n=[...prev] as (string|null)[];n[i]=card;return n})}
    else if(p[0]==="c"){const pos=p[1],i=Number(p[2]);setHtCards(prev=>{const cs=prev[pos]?[...prev[pos]]:[null,null] as (string|null)[];cs[i]=card;return{...prev,[pos]:cs}})}
  }
  const getCard = (target:string):string|null => {
    const p=target.split("|")
    if (p[0]==="b") return htBoard[Number(p[1])]??null
    if (p[0]==="c") return htCards[p[1]]?.[Number(p[2])]??null
    return null
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
      <AppleSheet open={isOpen} onClose={() => { setIsOpen(false); reset() }} locked={htSaving} zIndex={200} maxHeightVh={94} title="ハンド記録"
        pinned={
          <div className="rr-seg" role="tablist" aria-label="ハンド記録">
            {(["record","history"] as const).map(v => (
              <button key={v} type="button" role="tab" aria-selected={view===v} onClick={() => setView(v)}>{v==="record"?"記録":"履歴"}</button>
            ))}
          </div>
        }>
            {/* ─── RECORD VIEW ─────────────────────────────────────────── */}
            {view==="record" && (
              <div style={{ margin: '0 -8px' }}>

                {/* Controls — only on preflop */}
                {htStreet === "preflop" && (
                  <div className="px-4 pb-4 flex items-center gap-2">
                    {/* Player count */}
                    <div className="flex items-center">
                      <StepButton kind="minus" label="人数を減らす" size={30} hit={44} onClick={() => setHtCount(c=>Math.max(2,c-1))} />
                      <span className="tech-num text-[15px] font-bold px-1 min-w-[44px] text-center" style={{ color:CLR.ink }}>{htCount}人</span>
                      <StepButton kind="plus" label="人数を増やす" size={30} hit={44} onClick={() => setHtCount(c=>Math.min(10,c+1))} />
                    </div>

                    {/* Ante toggle */}
                    <label className="ml-auto flex items-center gap-2 text-[13px]" style={{ minHeight: 44, color: CLR.ink }}>アンティ
                      <button type="button" role="switch" aria-checked={htAnte} aria-label="アンティ" className="a-switch" onClick={() => setHtAnte(v=>!v)} />
                    </label>
                  </div>
                )}

                {/* ── Table(PokerART の卓を金・白で。components/HandTable.tsx) ── */}
                <div className="mx-2 mb-2">
                  <HandTable
                    height={372}
                    anchorPos={htHero ?? "BTN"}
                    board={htBoard}
                    boardCount={htStreet==="preflop"?0:htStreet==="flop"?3:htStreet==="turn"?4:5}
                    onBoardClick={i => setHtPick(`b|${i}`)}
                    pot={`POT ${pot%1===0?pot:pot.toFixed(1)} BB`}
                    seats={positions.map(pos => {
                      const isPerm=permFolded.has(pos), isCurr=currFolded.has(pos)
                      const sActs=htActions.filter(a=>a.street===htStreet&&a.position===pos)
                      const last=sActs[sActs.length-1]
                      let badge: HandSeatView["badge"] = null
                      if (htStreet==="preflop"&&(pos==="SB"||pos==="BB")) badge={text:pos,tone:"blind"}
                      if (last) badge = actionBadge(last)
                      return {
                        pos, cards: htCards[pos] ?? [null,null],
                        hidden: isPerm, dim: isCurr,
                        turn: htQueue[0]===pos && !isCurr,
                        selected: htSeat===pos && !isCurr,
                        hero: pos===htHero,
                        badge,
                        onClick: () => tapSeat(pos),
                      }
                    })}
                  />
                </div>

                {/* Queue */}
                {htQueue.length > 0 && (
                  <div className="px-4 mb-2 flex items-center gap-1 overflow-x-auto" style={{scrollbarWidth:"none"}}>
                    <span className="text-[11px] shrink-0 mr-1" style={{color:CLR.gray3}}>次のアクション</span>
                    {htQueue.map((pos,i) => (
                      <span key={`q_${i}_${pos}`} className="shrink-0 text-[12px] font-bold"
                        style={{ color:i===0?CLR.goldDk:CLR.gray3 }}>
                        {pos}{i<htQueue.length-1&&<ChevronRight size={12} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', marginLeft: 4, color: CLR.gray3 }} />}
                      </span>
                    ))}
                  </div>
                )}

                {/* Action panel */}
                {htSeat!==null && !permFolded.has(htSeat) && !currFolded.has(htSeat) && (
                  <div className="f-group mx-2 mb-4 p-4 pt-2">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[20px] font-bold" style={{color:CLR.ink,letterSpacing:"-0.02em"}}>{htSeat}</span>
                        {/* Hero toggle */}
                        <button type="button" role="switch" aria-checked={htSeat===htHero} aria-label="自分の席(Hero)にする" className="a-switch ml-2" onClick={() => setHtHero(htSeat===htHero?null:htSeat)} />
                        <span className="text-[13px]" style={{color:CLR.gray2}}>Hero</span>
                      </div>
                      <button type="button" aria-label="閉じる" className="a-round -mr-2" onClick={() => {setHtSeat(null);setHtActType("");setHtActAmt("")}}><span><FiX /></span></button>
                    </div>

                    {/* Cards */}
                    <div className="flex gap-2 mb-4">
                      {[0,1].map(i => {
                        const c=htCards[htSeat]?.[i]??null
                        return (
                          <button key={i} type="button" onClick={() => setHtPick(`c|${htSeat}|${i}`)}
                            className="flex flex-col items-center justify-center rounded-2xl font-bold active:scale-95 transition-all"
                            style={{ width:44,height:56,
                              background:c?"transparent":CLR.surface,
                              border:c?"none":`1.5px dashed ${CLR.border}`,
                              color:CLR.border }}>
                            {c?<PlayingCard card={c} height={56}/>:<span className="text-[22px] leading-none">?</span>}
                          </button>
                        )
                      })}
                      {(htCards[htSeat]?.[0]||htCards[htSeat]?.[1]) && (
                        <button type="button" onClick={() => setHtCards(prev=>{const n={...prev};delete n[htSeat!];return n})}
                          className="a-txt self-center" style={{color:CLR.red,fontSize:14}}>クリア</button>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap gap-2 mb-2">
                      {acts.map(act => {
                        const isSel    = htActType === act
                        const isFold   = act === "fold"
                        const isInstant = !["bet","raise","allin"].includes(act)
                        return (
                          <button key={act} type="button"
                            onClick={() => isInstant ? confirm(act) : setHtActType(isSel ? "" : act)}
                            aria-pressed={isSel}
                            className={`a-cap flex-1 min-w-[84px]${isSel ? (isFold ? " is-danger" : " is-main") : ""}`} style={{ minHeight: 44, padding: '0 12px', fontSize: 14 }}>
                            {ACT_JP[act]}
                          </button>
                        )
                      })}
                    </div>

                    {(htActType==="bet"||htActType==="raise"||htActType==="allin") && (
                      <input type="number" value={htActAmt} onChange={e=>setHtActAmt(e.target.value)} aria-label="額（BB）"
                        placeholder={htActType==="allin"?"チップ数（BB）":"金額（BB）"} autoFocus
                        className="w-full h-12 px-4 text-[16px] mb-2" />
                    )}

                    {(htActType==="bet"||htActType==="raise"||htActType==="allin") && (
                      <button type="button" onClick={() => confirm()}
                        className={`a-cap w-full ${htActType==="allin"?"is-danger":"is-main"}`}>
                        確定
                      </button>
                    )}

                    {/* Per-player note */}
                    {showNoteInput === htSeat ? (
                      <textarea
                        value={htNotes[htSeat]??''}
                        onChange={e => setHtNotes(prev => ({...prev, [htSeat!]: e.target.value}))}
                        placeholder="このプレイヤーについてメモ..."
                        rows={2}
                        autoFocus
                        aria-label="メモ" className="w-full px-4 py-2 text-[16px] resize-none mt-2"
                      />
                    ) : (
                      <button type="button" onClick={() => setShowNoteInput(htSeat)}
                        className="a-txt -ml-2 -mb-2" style={{ fontSize: 14 }}>
                        {htNotes[htSeat] ? 'メモを編集' : 'メモを追加'}
                      </button>
                    )}
                  </div>
                )}

                {/* Bottom nav: back button + save */}
                <div className="mx-2 flex gap-2">
                  {htStreet !== "preflop" && !htSavedId && (
                    <button type="button"
                      onClick={() => goStreet({flop:"preflop",turn:"flop",river:"turn"}[htStreet] as any)}
                      aria-label="前のストリートへ戻る" className="a-cap" style={{ padding: 0, width: 56 }}><ChevronLeft size={20} aria-hidden /></button>
                  )}
                  {htSavedId ? (
                    <div className="flex-1 space-y-2">
                      <p role="status" className="flex items-center justify-center gap-2 py-2 text-[15px] font-bold" style={{color:"#1E7B34"}}><Check size={18} strokeWidth={2.6} aria-hidden />保存しました</p>
                      <button type="button" onClick={() => share(htSavedId!,htTitle)}
                        className="a-cap is-main w-full">
                        <FiShare2 size={16}/> シェアする
                      </button>
                      <button type="button" onClick={() => {setIsOpen(false);reset()}}
                        className="a-cap w-full">
                        閉じる
                      </button>
                    </div>
                  ) : (
                    <button type="button" disabled={htSaving} onClick={handleSaveClick}
                      className="a-cap is-main flex-1">
                      {htSaving ? '保存中...' : '保存する'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ─── HISTORY VIEW ─────────────────────────────────────────── */}
            {view==="history" && (
              <div>
                {histLoading ? (
                  <div className="flex justify-center py-16">
                    <Loader />
                  </div>
                ) : histError ? (
                  <div role="alert" className="f-empty" style={{color:CLR.red}}>読み込みエラー<br /><span className="text-[11px] break-all">{histError}</span></div>
                ) : history.length===0 ? (
                  <div className="f-empty">
                    <p className="term-comment text-[17px] font-bold" style={{color:CLR.ink}}>まだ記録がありません</p>
                    <p className="mb-6">記録タブからハンドを作成できます</p>
                    <button type="button" onClick={() => setView("record")} className="a-cap is-main">記録を始める</button>
                  </div>
                ) : (
                  <div className="f-group">
                    {history.map(h => {
                      const isExp = expandedHandId === h.id
                      const streets = (["preflop","flop","turn","river"] as const).filter(st =>
                        (h.actions??[]).some(a => a.street===st)
                      )
                      const boardCards = [
                        ...(h.board?.flop??[]),
                        ...(h.board?.turn ? [h.board.turn] : []),
                        ...(h.board?.river ? [h.board.river] : []),
                      ]
                      return (
                        <div key={h.id} className="border-t border-[var(--hairline)] first:border-t-0">
                          {/* Header row — tap to expand */}
                          <button type="button"
                            onClick={() => setExpandedHandId(isExp ? null : h.id)}
                            aria-expanded={isExp} className="f-row">
                            <div className="flex-1 min-w-0">
                              <p className="text-[15px] font-bold truncate" style={{color:CLR.ink}}>{h.title||"ハンドレビュー"}</p>
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                <span className="text-[12px] font-bold mr-1" style={{color:CLR.gray2}}>{h.heroPosition}</span>
                                {(h.heroCards??[]).map((c,i) => <MiniCard key={i} card={c}/>)}
                                {boardCards.length>0 && <>
                                  <span style={{color:CLR.border,fontSize:10}}>·</span>
                                  {boardCards.map((c,i) => <MiniCard key={i} card={c}/>)}
                                </>}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {h.createdAt?.seconds && (
                                <span className="text-[10px]" style={{color:CLR.gray3}}>{fmtDate(h.createdAt.seconds)}</span>
                              )}
                              <ChevronDown size={17} aria-hidden className="f-chev" style={{transition:'transform 0.2s',transform:isExp?'rotate(180deg)':'none'}} />
                            </div>
                          </button>

                          {/* Expanded detail */}
                          {isExp && (
                            <div>
                              {/* Street-by-street action */}
                              <div className="px-4 pt-2 pb-1 space-y-1">
                                {streets.map(st => {
                                  const stActs = (h.actions??[]).filter(a => a.street===st)
                                  return (
                                    <div key={st} className="flex gap-2 items-start">
                                      <span className="tech-num text-[12px] font-bold shrink-0" style={{color:CLR.gray3,width:24,lineHeight:'20px'}}>
                                        {st==="preflop"?"PF":st==="flop"?"F":st==="turn"?"T":"R"}
                                      </span>
                                      <p className="text-[13px] leading-relaxed" style={{color:CLR.gray2}}>
                                        {stActs.map((a,i) => {
                                          const isHeroAct = a.position===h.heroPosition
                                          const amtStr = a.amount!=null ? ` ${a.amount}` : ""
                                          return (
                                            <span key={i}>
                                              {i>0 && <span style={{color:CLR.border}}> · </span>}
                                              <span style={{color:isHeroAct?CLR.goldDk:CLR.gray2,fontWeight:isHeroAct?700:400}}>
                                                {a.position}
                                              </span>
                                              <span style={{color:CLR.gray3}}> {ACT_JP[a.action]}{amtStr}</span>
                                            </span>
                                          )
                                        })}
                                      </p>
                                    </div>
                                  )
                                })}
                              </div>

                              {/* Notes (per-player) */}
                              {h.notes && Object.keys(h.notes).length>0 && (
                                <div className="px-4 pb-2 space-y-1">
                                  {Object.entries(h.notes).map(([pos, note]) => note ? (
                                    <p key={pos} className="text-[13px]" style={{color:CLR.gray2}}>
                                      <span style={{fontWeight:600,color:pos===h.heroPosition?CLR.goldDk:CLR.gray2}}>{pos}</span>: {note}
                                    </p>
                                  ) : null)}
                                </div>
                              )}

                              {/* Actions */}
                              <div className="flex items-center px-2 pb-2">
                                <button type="button" onClick={() => share(h.id,h.title)} className="a-txt flex items-center gap-2" style={{ fontSize: 14 }}><FiShare2 size={15}/>シェア</button>
                                <button type="button" onClick={() => { setViewingHand(h); setReplayStep(0); setReplayPlaying(false) }} className="a-txt" style={{ fontSize: 14 }}>詳細</button>
                                <button type="button" onClick={() => setDelConfirmId(h.id)} aria-label="このハンドを削除" className="a-txt ml-auto" style={{ width: 44, color: CLR.red }}><FiTrash2 size={17} style={{ margin: '0 auto' }}/></button>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

      </AppleSheet>

      <AppleDialog open={showTitlePopup} onClose={() => {}} dismissible={false} title="タイトルをつける" message="後から履歴で探しやすくなります"
        actions={[
          { label: 'スキップ', onClick: () => { setShowTitlePopup(false); save() } },
          { label: '保存', kind: 'main', onClick: () => { setShowTitlePopup(false); save() } },
        ]}>
        <input value={htTitle} onChange={e=>setHtTitle(e.target.value)} aria-label="タイトル" placeholder="例: BTNからの3bet対応" autoFocus
          className="w-full h-12 px-4 mt-4 text-[16px]" />
      </AppleDialog>

      <ConfirmDialog onClose={() => setDelConfirmId(null)} request={delConfirmId
        ? { title: 'ハンドを削除しますか？', message: 'この操作は取り消せません。', action: '削除', destructive: true, run: () => delHand(delConfirmId) } : null} />

      {/* ── Card picker ── */}
      <AppleSheet open={htPick!==null} onClose={() => setHtPick(null)} zIndex={210} title="カードを選択">
        {htPick!==null && (
          <div className="f-group p-2 space-y-1">
            {HAND_SUITS.map(suit => (
              <div key={suit} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 2 }}>
                {HAND_RANKS.map(rank => {
                  const card=`${rank}${suit}`
                  const curr=getCard(htPick)
                  const used=usedCards.has(card)&&curr!==card
                  return (
                    <button key={card} type="button" disabled={used} aria-label={card} aria-pressed={curr===card}
                      onClick={() => {
                        const t=htPick!; const cv=getCard(t)
                        if (cv===card){setCard(t,null);setHtPick(null);return}
                        setCard(t,card)
                        const p=t.split("|")
                        if (p[0]==="c"&&p[2]==="0") setHtPick(`c|${p[1]}|1`)
                        else if (p[0]==="b"&&Number(p[1])<2) setHtPick(`b|${Number(p[1])+1}`)
                        else setHtPick(null)
                      }}
                      className="pressable flex items-center justify-center rounded-lg"
                      style={{ minHeight: 56, opacity:used?0.2:1, boxShadow:curr===card?`inset 0 0 0 2px ${CLR.gold}`:"none" }}>
                      <PlayingCard card={card} height={46}/>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </AppleSheet>

      {/* ── Hand Replay Popup ── */}
      <AppleSheet open={!!viewingHand} onClose={() => setViewingHand(null)} zIndex={220} maxHeightVh={94} title={viewingHand?.title||"ハンドレビュー"}
        subtitle={viewingHand && `${viewingHand.heroPosition} · ${(viewingHand.playerPositions ?? [...new Set((viewingHand.actions ?? []).map(a => a.position))]).length}人`}>
        {viewingHand && (() => {
          const allActs   = viewingHand.actions ?? []
          const totalSteps = allActs.length
          const shownActs  = allActs.slice(0, replayStep)
          const curAct     = replayStep > 0 ? allActs[replayStep - 1] : null
          const rPositions = viewingHand.playerPositions ?? [...new Set(allActs.map(a => a.position))]

          // per-seat latest action in shownActs
          const seatActMap: Record<string,HAction> = {}
          shownActs.forEach(a => { seatActMap[a.position] = a })

          // folded seats
          const foldedSeats = new Set(shownActs.filter(a=>a.action==="fold").map(a=>a.position))

          // board visibility
          const hasFlopAct  = shownActs.some(a=>a.street==="flop")
          const hasTurnAct  = shownActs.some(a=>a.street==="turn")
          const hasRiverAct = shownActs.some(a=>a.street==="river")
          const flop  = hasFlopAct  ? (viewingHand.board?.flop  ?? []) : []
          const turn  = hasTurnAct  ? (viewingHand.board?.turn  ?? null) : null
          const river = hasRiverAct ? (viewingHand.board?.river ?? null) : null

          const streets = (["preflop","flop","turn","river"] as const).filter(st =>
            allActs.some(a => a.street === st)
          )

          return (
            <>
                {/* Table(記録画面と同じ卓。components/HandTable.tsx) */}
                <div className="-mx-2">
                  <HandTable
                    height={340}
                    anchorPos={viewingHand.heroPosition || "BTN"}
                    board={[...(flop ?? []), turn, river]}
                    boardCount={river ? 5 : turn ? 4 : flop.length > 0 ? 3 : 0}
                    pot={(() => { const st = buildHandReplay(viewingHand)[replayStep]; return st ? `POT ${st.snapshot.pot} BB` : null })()}
                    seats={rPositions.map(pos => {
                      const act = seatActMap[pos]
                      const isHero = pos === viewingHand.heroPosition
                      return {
                        pos,
                        cards: isHero ? (viewingHand.heroCards ?? []) : (viewingHand.villainCards?.[pos] ?? []),
                        dim: foldedSeats.has(pos),
                        turn: curAct?.position === pos,
                        hero: isHero,
                        // 札はいまのストリートのアクションだけ(PokerART と同じ)
                        badge: act && (act.street === curAct?.street || act.action === "fold") ? actionBadge(act) : null,
                      }
                    })}
                  />
                </div>

                {/* Replay controls */}
                <div className="flex items-center justify-center gap-2 py-2">
                  <RingButton label="最初へ" onClick={() => { setReplayStep(0); setReplayPlaying(false) }} icon={<ChevronsLeft />} />
                  <RingButton label="1つ戻る" onClick={() => setReplayStep(s => Math.max(0,s-1))} icon={<ChevronLeft />} />
                  <button type="button" onClick={() => setReplayPlaying(p => !p)} aria-label={replayPlaying ? '止める' : '再生'} className="a-cap is-main" style={{ width: 56, minHeight: 56, padding: 0 }}>
                    {replayPlaying ? <Pause size={20} strokeWidth={2} fill="currentColor" aria-hidden /> : <Play size={20} strokeWidth={2} fill="currentColor" aria-hidden />}
                  </button>
                  <RingButton label="1つ進む" onClick={() => setReplayStep(s => Math.min(s+1,totalSteps))} icon={<ChevronRight />} />
                  <RingButton label="最後へ" onClick={() => { setReplayStep(totalSteps); setReplayPlaying(false) }} icon={<ChevronsRight />} />
                </div>
                <p className="tech-num text-center text-[12px] pb-2" style={{color:CLR.gray3}}>{replayStep}/{totalSteps}</p>

                {/* Action text list — all shown, current highlighted */}
                <div>
                  {streets.map(st => {
                    const stActs = allActs.filter(a => a.street===st)
                    const stLabel = {preflop:"プリフロップ",flop:"フロップ",turn:"ターン",river:"リバー"}[st]
                    return (
                      <div key={st}>
                        <p className="f-h">{stLabel}</p>
                        <div className="f-group">
                          {stActs.map((a, i) => {
                            const globalIdx = allActs.indexOf(a)
                            const isCurrent = globalIdx === replayStep - 1
                            const isFuture  = globalIdx > replayStep - 1
                            const isHeroAct = a.position === viewingHand.heroPosition
                            return (
                              <div key={i} aria-current={isCurrent || undefined} className="f-row" style={{ minHeight: 44, fontSize: 14, background: isCurrent ? 'rgba(242,169,0,0.16)' : undefined }}>
                                <span className="font-bold shrink-0"
                                  style={{width:40,color:isHeroAct?CLR.goldDk:CLR.gray2,opacity:isFuture?0.45:1}}>{a.position}</span>
                                <span style={{opacity:isFuture?0.45:1,color:
                                  a.action==="fold"?CLR.gray3:
                                  a.action==="bet"||a.action==="raise"?CLR.goldDk:
                                  a.action==="allin"?CLR.red:CLR.ink}}>
                                  {ACT_JP[a.action]}{a.amount!=null?` ${a.amount} BB`:""}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                  {/* RRPoker link */}
                  <div className="text-center pt-2 pb-2">
                    <a href="/home" className="inline-flex items-center text-[12px]" style={{color:CLR.gray3,textDecoration:'none',minHeight:44}}>
                      Powered by&nbsp;<span style={{color:CLR.goldDk,fontWeight:700}}>RRPOKER</span>
                    </a>
                  </div>
                </div>
            </>
          )
        })()}
      </AppleSheet>

      <AppleSheet open={itmOpen} onClose={() => setItmOpen(false)} zIndex={200} maxHeightVh={94} title="インマネ確率計算機">
        <div className="f-group">
          {([
            { label: "残りプレイヤー数",   value: itmRemaining, setter: setItmRemaining, placeholder: "例: 20" },
            { label: "インマネ人数",       value: itmSpots,     setter: setItmSpots,     placeholder: "例: 15" },
            { label: "自分のチップ数",     value: itmMyChips,   setter: setItmMyChips,   placeholder: "例: 45000" },
            { label: "アベレージスタック", value: itmAvgStack,  setter: setItmAvgStack,  placeholder: "例: 25000" },
          ] as { label:string; value:string; setter:(v:string)=>void; placeholder:string }[]).map(({ label, value, setter, placeholder }) => (
            <label key={label} className="f-row">
              <span style={{ flexShrink: 0 }}>{label}</span>
              <input type="number" inputMode="numeric" className="f-l tech-num" value={value} onChange={e => setter(e.target.value)} placeholder={placeholder} />
            </label>
          ))}
        </div>
        <p className="f-note">あなたの現在のチップ数から、インマネ確率を推定します。あくまで目安であり、スキル差などは考慮していません。</p>
        {itmResult && (<>
          <div style={{ padding: '24px 0 20px', textAlign: 'center' }} role="status">
            <p style={{ fontSize: 13, color: 'var(--label2)' }}>推定インマネ確率</p>
            <p className="tech-num" style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.05em', color: 'var(--accent-ink)' }}>{itmResult.probability.toFixed(1)}<span style={{ fontSize: 26, letterSpacing: 0 }}>%</span></p>
          </div>
          <div className="f-group">
            {([
              { label: "チップ比率",   value: `${itmResult.chipRatio.toFixed(1)}%` },
              { label: "アベレージ",   value: itmResult.avgStack.toLocaleString() },
              { label: "アベレージ比", value: `×${itmResult.avgRatio.toFixed(2)}` },
            ]).map(({ label, value }) => <div key={label} className="f-row"><span className="f-l">{label}</span><span className="f-v">{value}</span></div>)}
          </div>
        </>)}
      </AppleSheet>
    </>
  )
}

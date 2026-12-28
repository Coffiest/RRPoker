import AppleSheet from "@/components/AppleSheet"
import AppleDialog from "@/components/AppleDialog"
import Popover from "@/components/Popover"
import StepButton from "@/components/StepButton"
import Loader from "@/components/Loader"
import PlayerAvatar from "@/components/PlayerAvatar"
import { useEffect, useRef, useState } from "react"
import { FiEdit2, FiMoreHorizontal, FiTrash2 } from "react-icons/fi"
import {
  collection,
  doc,
  getDocs,
  getDoc,
  increment,
  query,
  where,
  onSnapshot,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore"
import { db } from "@/lib/firebase"

type PlayerManageModalProps = {
  /** 全画面のタイマーの上に出すときは大きくする */
  zIndex?: number
  tournamentId: string
  storeId: string | null
  balanceGroupId?: string
  chipUnit?: string
  chipUnitBefore?: boolean
  onClose: () => void
  /** QR から開いたとき: このプレイヤーだけを表示し、autoAction を 1 回だけ行う(確定は ✓ で、普段と同じ処理) */
  focusPlayerId?: string
  autoAction?: "entry" | "reentry" | "addon" | "bust"
}

type PlayerExtra = {
  currentBalance: number
  pendingPurchases: Array<{ type: "entry" | "reentry" | "addon"; amount: number }>
  virtualBalance: number
}

type InsufficientAlert = {
  playerId: string
  type: "entry" | "reentry" | "addon"
  fee: number
}

function fmtChip(amount: number, unit?: string, before?: boolean): string {
  if (!unit) return amount.toLocaleString()
  return before ? `${unit}${amount.toLocaleString()}` : `${amount.toLocaleString()}${unit}`
}

export default function PlayerManageModal({ tournamentId, storeId, balanceGroupId, chipUnit, chipUnitBefore, onClose, focusPlayerId, autoAction, zIndex = 300 }: PlayerManageModalProps) {
  const [players, setPlayers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [newTempName, setNewTempName] = useState("")
  const [localPlayers, setLocalPlayers] = useState<any[]>([])
  const [localBust, setLocalBust] = useState(0)
  const [search, setSearch] = useState("")

  const [entryFee, setEntryFee] = useState(0)
  const [reentryFee, setReentryFee] = useState(0)
  const [addonFee, setAddonFee] = useState(0)
  // スタック(エントリーとリエントリーが同じか・アドオンがあるかを決める。2026-11-09)
  const [entryStack, setEntryStack] = useState(0)
  const [reentryStack, setReentryStack] = useState(0)
  const [addonStack, setAddonStack] = useState(0)
  // 開いたときのバスト数(変更を「10→11」と赤で見せる)
  const [origBust, setOrigBust] = useState<number | null>(null)

  const [playerExtras, setPlayerExtras] = useState<Record<string, PlayerExtra>>({})
  const [originalPlayers, setOriginalPlayers] = useState<any[]>([])
  const [insufficientAlert, setInsufficientAlert] = useState<InsufficientAlert | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const balancesFetchedRef = useRef(false)
  const bustDirtyRef = useRef(false)

  // ── Load tournament + players ──────────────────────────────────────────────
  useEffect(() => {
    if (!storeId || !tournamentId) { setLoading(false); return }
    setLoading(true)

    const tournamentRef = doc(db, "stores", storeId, "tournaments", tournamentId)
    const unsubTournament = onSnapshot(tournamentRef, snap => {
      if (snap.exists()) {
        const d = snap.data()
        if (!bustDirtyRef.current) setLocalBust(d.bustCount ?? 0)
        setOrigBust(prev => prev ?? (d.bustCount ?? 0))
        setEntryFee(Number(d.entryFee ?? 0))
        setReentryFee(Number(d.reentryFee ?? 0))
        setAddonFee(Number(d.addonFee ?? 0))
        setEntryStack(Number(d.entryStack ?? 0))
        setReentryStack(Number(d.reentryStack ?? 0))
        setAddonStack(Number(d.addonStack ?? 0))
      }
    })

    // QR から開いたとき(focusPlayerId)は、そのプレイヤー 1 人分だけを同時に読む。
    // 以前は店にいる全員の参加記録と全員の残高を読み終えるまで待ち、エントリーが出るまで遅れていた(オーナー指定・2026-11-07)
    if (focusPlayerId) {
      let alive = true
      ;(async () => {
        try {
          const [entrySnap, userSnap, balSnap] = await Promise.all([
            getDoc(doc(db, "stores", storeId, "tournaments", tournamentId, "entries", focusPlayerId)),
            getDoc(doc(db, "users", focusPlayerId)),
            getDoc(doc(db, "users", focusPlayerId, "storeBalances", balanceGroupId ?? storeId)).catch(() => null),
          ])
          if (!alive) return
          const e = entrySnap.data(), u = userSnap.data()
          const one = {
            id: focusPlayerId, name: u?.name ?? e?.name ?? "", iconUrl: u?.iconUrl, isTemp: focusPlayerId.startsWith("temp_"),
            entryCount: e?.entryCount ?? 0, reentryCount: e?.reentryCount ?? 0, addonCount: e?.addonCount ?? 0,
          }
          const balance = balSnap?.exists() ? (balSnap.data()?.balance ?? 0) : 0
          balancesFetchedRef.current = true
          setPlayers([one]); setLocalPlayers([one]); setOriginalPlayers([one])
          setPlayerExtras({ [focusPlayerId]: { currentBalance: balance, pendingPurchases: [], virtualBalance: balance } })
          setError("")
        } catch {
          if (alive) setError("プレイヤー情報の取得に失敗しました")
        }
        if (alive) setLoading(false)
      })()
      return () => { alive = false; unsubTournament() }
    }

    const unsub = onSnapshot(
      query(collection(db, "users"), where("currentStoreId", "==", storeId)),
      async (usersSnap) => {
        try {
          const listMap: Record<string, any> = {}

          const entriesSnap = await getDocs(
            collection(db, "stores", storeId, "tournaments", tournamentId, "entries")
          )
          entriesSnap.forEach(d => {
            const data = d.data()
            listMap[d.id] = {
              id: d.id,
              name: data.name ?? "",
              isTemp: d.id.startsWith("temp_"),
              entryCount: data.entryCount ?? 0,
              reentryCount: data.reentryCount ?? 0,
              addonCount: data.addonCount ?? 0,
            }
          })

          for (const userDoc of usersSnap.docs) {
            const userData = userDoc.data()
            const id = userDoc.id
            if (listMap[id]) {
              listMap[id] = { ...listMap[id], name: userData.name ?? listMap[id].name, iconUrl: userData.iconUrl }
            } else {
              listMap[id] = { id, name: userData.name, iconUrl: userData.iconUrl, entryCount: 0, reentryCount: 0, addonCount: 0 }
            }
          }

          const list = Object.values(listMap)
          setPlayers(list)
          setLocalPlayers(list)
          setError("")
        } catch {
          setError("プレイヤー情報の取得に失敗しました")
        }
        setLoading(false)
      }
    )

    return () => { unsub(); unsubTournament() }
  }, [storeId, tournamentId, focusPlayerId, balanceGroupId])

  // ── Fetch balances once after first load ───────────────────────────────────
  useEffect(() => {
    if (!storeId || players.length === 0 || balancesFetchedRef.current) return
    balancesFetchedRef.current = true

    const fetchBalances = async () => {
      const realPlayers = players.filter(p => !p.isTemp)
      const snaps = await Promise.all(
        realPlayers.map(p =>
          getDoc(doc(db, "users", p.id, "storeBalances", balanceGroupId ?? storeId!)).catch(() => null)
        )
      )
      const extras: Record<string, PlayerExtra> = {}
      snaps.forEach((snap, i) => {
        const id = realPlayers[i].id
        const balance = snap?.exists() ? (snap.data()?.balance ?? 0) : 0
        extras[id] = { currentBalance: balance, pendingPurchases: [], virtualBalance: balance }
      })
      setPlayerExtras(extras)
      setOriginalPlayers(players)
    }

    fetchBalances()
  }, [players, storeId])

  // ── Helpers ────────────────────────────────────────────────────────────────
  const getFee = (field: string) => {
    if (field === "entryCount") return entryFee
    if (field === "reentryCount") return reentryFee
    return addonFee
  }

  const getType = (field: string): "entry" | "reentry" | "addon" => {
    if (field === "entryCount") return "entry"
    if (field === "reentryCount") return "reentry"
    return "addon"
  }

  // ── Entry count change ─────────────────────────────────────────────────────
  const handleEntryChange = (
    playerId: string,
    field: "entryCount" | "reentryCount" | "addonCount",
    delta: number
  ) => {
    const player = localPlayers.find(p => p.id === playerId)
    if (!player) return
    if ((player[field] ?? 0) + delta < 0) return

    const fee = getFee(field)
    const type = getType(field)
    const extra = playerExtras[playerId]

    if (!player.isTemp && extra && delta > 0 && fee > 0) {
      if (extra.virtualBalance < fee) {
        setInsufficientAlert({ playerId, type, fee })
        return
      }
      // Normal deduction
      setPlayerExtras(prev => ({
        ...prev,
        [playerId]: { ...prev[playerId], virtualBalance: prev[playerId].virtualBalance - fee },
      }))
    }

    if (!player.isTemp && extra && delta < 0 && fee > 0) {
      // pendingPurchasesに該当typeがあればそちらを先に取り消す（チップが増えるバグ対策）
      const pendingPurchases = extra.pendingPurchases
      let lastMatchIdx = -1
      for (let i = pendingPurchases.length - 1; i >= 0; i--) {
        if (pendingPurchases[i].type === type) { lastMatchIdx = i; break }
      }
      if (lastMatchIdx >= 0) {
        const newPending = pendingPurchases.filter((_, i) => i !== lastMatchIdx)
        setPlayerExtras(prev => ({
          ...prev,
          [playerId]: { ...prev[playerId], pendingPurchases: newPending },
        }))
      } else {
        // 通常の残高返金
        setPlayerExtras(prev => ({
          ...prev,
          [playerId]: { ...prev[playerId], virtualBalance: prev[playerId].virtualBalance + fee },
        }))
      }
    }

    setLocalPlayers(prev =>
      prev.map(p => p.id === playerId ? { ...p, [field]: (p[field] ?? 0) + delta } : p)
    )
  }

  // ── Confirm insufficient purchase ──────────────────────────────────────────
  const confirmInsufficientPurchase = () => {
    if (!insufficientAlert) return
    const { playerId, type, fee } = insufficientAlert

    // Record pending purchase (virtualBalance unchanged: purchase cancels out with fee)
    setPlayerExtras(prev => ({
      ...prev,
      [playerId]: {
        ...prev[playerId],
        pendingPurchases: [...prev[playerId].pendingPurchases, { type, amount: fee }],
      },
    }))

    const field = type === "entry" ? "entryCount" : type === "reentry" ? "reentryCount" : "addonCount"
    setLocalPlayers(prev =>
      prev.map(p => p.id === playerId ? { ...p, [field]: (p[field] ?? 0) + 1 } : p)
    )

    setInsufficientAlert(null)
  }

  // ── Preview calc ───────────────────────────────────────────────────────────
  const computePreview = (player: any) => {
    if (player.isTemp) return null
    const extra = playerExtras[player.id]
    if (!extra) return null
    const orig = originalPlayers.find(p => p.id === player.id)

    const entryDiff   = (player.entryCount   ?? 0) - (orig?.entryCount   ?? 0)
    const reentryDiff = (player.reentryCount ?? 0) - (orig?.reentryCount ?? 0)
    const addonDiff   = (player.addonCount   ?? 0) - (orig?.addonCount   ?? 0)

    const totalFees =
      Math.max(0, entryDiff)   * entryFee +
      Math.max(0, reentryDiff) * reentryFee +
      Math.max(0, addonDiff)   * addonFee

    const totalRefunds =
      Math.max(0, -entryDiff)   * entryFee +
      Math.max(0, -reentryDiff) * reentryFee +
      Math.max(0, -addonDiff)   * addonFee

    const totalPurchase = extra.pendingPurchases.reduce((s, p) => s + p.amount, 0)
    const netFee = totalRefunds - totalFees
    const finalBalance = extra.currentBalance + totalPurchase + netFee

    if (totalFees === 0 && totalRefunds === 0 && totalPurchase === 0) return null
    return { balance: extra.currentBalance, totalPurchase, netFee, finalBalance }
  }

  // ── Save ───────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!storeId || !tournamentId) return
    setIsSaving(true)
    try {
      const CHUNK = 490
      type WriteOp = (b: ReturnType<typeof writeBatch>) => void
      const ops: WriteOp[] = []

      const tournamentRef = doc(db, "stores", storeId, "tournaments", tournamentId)
      let totalEntry = 0, totalReentry = 0, totalAddon = 0

      for (const player of localPlayers) {
        const entryRef = doc(db, "stores", storeId, "tournaments", tournamentId, "entries", player.id)
        const before = originalPlayers.find(p => p.id === player.id)

        // 数量は絶対値ではなく「この画面を開いてからの差」を足し込む。
        //
        // 以前は画面が持っている値をそのまま書いていたため、モーダルを開いたまま
        // プレイヤーが自分の端末からリエントリーすると、保存した瞬間にその1回が
        // 消えていた(画面は古い値を持っているため)。increment なら両者の変更が
        // 打ち消し合わずに足し合わさる。
        const dEntry   = (player.entryCount   ?? 0) - (before?.entryCount   ?? 0)
        const dReentry = (player.reentryCount ?? 0) - (before?.reentryCount ?? 0)
        const dAddon   = (player.addonCount   ?? 0) - (before?.addonCount   ?? 0)

        const entryData: Record<string, any> = { name: player.name ?? "", isTemp: player.isTemp ?? false }
        if (dEntry   !== 0) entryData.entryCount   = increment(dEntry)
        if (dReentry !== 0) entryData.reentryCount = increment(dReentry)
        if (dAddon   !== 0) entryData.addonCount   = increment(dAddon)
        // 新しく作る行には、増分ではなく初期値が要る。
        if (!before) {
          entryData.entryCount   = player.entryCount   ?? 0
          entryData.reentryCount = player.reentryCount ?? 0
          entryData.addonCount   = player.addonCount   ?? 0
        }
        ops.push(b => b.set(entryRef, entryData, { merge: true }))

        totalEntry   += dEntry
        totalReentry += dReentry
        totalAddon   += dAddon

        if (player.isTemp) continue
        const extra = playerExtras[player.id]
        const orig  = originalPlayers.find(p => p.id === player.id)
        if (!extra) continue

        const entryDiff   = (player.entryCount   ?? 0) - (orig?.entryCount   ?? 0)
        const reentryDiff = (player.reentryCount ?? 0) - (orig?.reentryCount ?? 0)
        const addonDiff   = (player.addonCount   ?? 0) - (orig?.addonCount   ?? 0)

        const totalFees =
          Math.max(0, entryDiff)   * entryFee +
          Math.max(0, reentryDiff) * reentryFee +
          Math.max(0, addonDiff)   * addonFee

        const totalRefunds =
          Math.max(0, -entryDiff)   * entryFee +
          Math.max(0, -reentryDiff) * reentryFee +
          Math.max(0, -addonDiff)   * addonFee

        const totalPurchase = extra.pendingPurchases.reduce((s, p) => s + p.amount, 0)
        const balanceDelta  = totalPurchase - totalFees + totalRefunds
        const netGainDelta  = -totalFees + totalRefunds

        if (balanceDelta !== 0 || netGainDelta !== 0) {
          const balRef = doc(db, "users", player.id, "storeBalances", balanceGroupId ?? storeId!)
          const upd: any = { balance: increment(balanceDelta) }
          if (netGainDelta !== 0) upd.netGain = increment(netGainDelta)
          ops.push(b => b.update(balRef, upd))
        }

        for (const purchase of extra.pendingPurchases) {
          const txRef = doc(collection(db, "transactions"))
          const txData = { storeId, playerId: player.id, playerName: player.name ?? null, amount: purchase.amount, direction: "add", type: "store_chip_purchase", tournamentId, createdAt: serverTimestamp() }
          ops.push(b => b.set(txRef, txData))
        }

        const txDefs = [
          { diff: entryDiff,   fee: entryFee,   type: "store_tournament_entry" },
          { diff: reentryDiff, fee: reentryFee, type: "store_tournament_reentry" },
          { diff: addonDiff,   fee: addonFee,   type: "store_tournament_addon" },
        ]
        for (const tx of txDefs) {
          // 参加費が 0 でも参加の記録は残す(チップ履歴にすべての参加が出るように。2026-11-10)
          if (tx.diff === 0) continue
          const txRef = doc(collection(db, "transactions"))
          const txData = { storeId, playerId: player.id, playerName: player.name ?? null, amount: Math.abs(tx.diff) * tx.fee, direction: tx.diff > 0 ? "subtract" : "add", type: tx.type, tournamentId, createdAt: serverTimestamp() }
          ops.push(b => b.set(txRef, txData))
        }
      }

      // 消した仮プレイヤー: 参加記録を消し、その人の分を大会の合計からも引く(2026-11-09)。
      // 以前は画面の一覧から外すだけで、開き直すと復活していた
      for (const before of originalPlayers) {
        if (!before.isTemp || localPlayers.some(p => p.id === before.id)) continue
        ops.push(b => b.delete(doc(db, "stores", storeId, "tournaments", tournamentId, "entries", before.id)))
        totalEntry   -= before.entryCount   ?? 0
        totalReentry -= before.reentryCount ?? 0
        totalAddon   -= before.addonCount   ?? 0
      }

      // tournament update goes in the last chunk
      // 合計も同じ理由で増分。bustCount だけは店員が直接その数を指定する値なので絶対値のまま。
      const totalUpdate: Record<string, any> = { bustCount: localBust }
      if (totalEntry   !== 0) totalUpdate.totalEntry   = increment(totalEntry)
      if (totalReentry !== 0) totalUpdate.totalReentry = increment(totalReentry)
      if (totalAddon   !== 0) totalUpdate.totalAddon   = increment(totalAddon)
      ops.push(b => b.update(tournamentRef, totalUpdate))

      // commit in chunks of CHUNK ops
      for (let i = 0; i < ops.length; i += CHUNK) {
        const batch = writeBatch(db)
        ops.slice(i, i + CHUNK).forEach(op => op(batch))
        await batch.commit()
      }
    } catch (e) {
      console.error(e)
    } finally {
      setIsSaving(false)
    }
    onClose()
  }

  // ── Misc handlers ──────────────────────────────────────────────────────────
  const handleTournamentBustChange = (delta: number) => {
    if (delta < 0 && localBust <= 0) return
    bustDirtyRef.current = true
    setLocalBust(prev => prev + delta)
  }

  const addTempPlayer = () => {
    if (!newTempName.trim()) return
    setLocalPlayers(prev => [...prev, {
      id: "temp_" + Date.now(), name: newTempName, isTemp: true,
      entryCount: 0, reentryCount: 0, addonCount: 0,
    }])
    setNewTempName("")
  }

  const deleteTempPlayer = (id: string) => setLocalPlayers(prev => prev.filter(p => p.id !== id))

  const updateTempPlayerName = (id: string, name: string) =>
    setLocalPlayers(prev => prev.map(p => p.id === id ? { ...p, name } : p))

  // QR から開いたとき: そのプレイヤーに絞り、頼まれた操作を 1 回だけ(残高の扱いは手で + を押したときと同じ)
  const autoDoneRef = useRef(false)
  useEffect(() => {
    if (!focusPlayerId || autoDoneRef.current || loading) return
    const pl = localPlayers.find(p => p.id === focusPlayerId)
    if (!pl) return
    if (autoAction && autoAction !== "bust" && !playerExtras[focusPlayerId]) return // 残高の読み込み待ち
    autoDoneRef.current = true
    setSearch(pl.name ?? "")
    if (autoAction === "bust") handleTournamentBustChange(1)
    else if (autoAction) handleEntryChange(focusPlayerId, autoAction === "entry" ? "entryCount" : autoAction === "reentry" ? "reentryCount" : "addonCount", 1)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPlayerId, autoAction, loading, localPlayers, playerExtras])

  // 仮プレイヤーは検索に関係なく常に一番上に固定(足した順)。その下に検索に合うプレイヤー
  // 並び(2026-11-09): いま足した仮プレイヤーを一番上、その下はエントリー数(E+R)の多い順、まだの人は一番下。
  // 並びは開いたときの数で決める(押すたびにカードが動かないように)
  const origCount = (id: string) => { const o = originalPlayers.find(p => p.id === id); return o ? (o.entryCount ?? 0) + (o.reentryCount ?? 0) : -1 }
  const kw = search.toLowerCase()
  const allPlayers = focusPlayerId ? localPlayers.filter(p => p.id === focusPlayerId) : [
    ...localPlayers.filter(p => p.isTemp && origCount(p.id) < 0),
    ...localPlayers
      .filter(p => !(p.isTemp && origCount(p.id) < 0) && (p.isTemp || (p.name ?? "").toLowerCase().includes(kw)))
      .sort((a, b) => Math.max(0, origCount(b.id)) - Math.max(0, origCount(a.id))),
  ]
  const [tempMenu, setTempMenu] = useState<{ id: string; top: number; right: number } | null>(null)
  // 名前の変更はブラウザ標準の入力小窓(window.prompt)ではなく、アプリの入力画面で行う
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const renameTempPlayer = (id: string) => {
    setRenaming({ id, name: localPlayers.find(p => p.id === id)?.name ?? "" })
  }
  const submitRename = () => {
    if (renaming && renaming.name.trim()) updateTempPlayerName(renaming.id, renaming.name.trim())
    setRenaming(null)
  }

  // ── 出す項目(2026-11-09)──────────────────────────────────────────────────
  // エントリーとリエントリーの金額・スタックが同じ大会は E だけ(+ は全部エントリーとして記録。
  // − はリエントリーがあれば先にそちらを減らす)。アドオンの金額もスタックも無い大会は A を出さない。
  const eqER = entryFee === reentryFee && entryStack === reentryStack
  const hasAddon = addonFee > 0 || addonStack > 0
  type Field = { key: string; label: string; value: (p: any) => number; plus: (p: any) => void; minus: (p: any) => void }
  const fields: Field[] = [
    eqER
      ? { key: 'E', label: 'Entry', value: p => (p.entryCount ?? 0) + (p.reentryCount ?? 0),
          plus: p => handleEntryChange(p.id, 'entryCount', 1),
          minus: p => handleEntryChange(p.id, (p.reentryCount ?? 0) > 0 ? 'reentryCount' : 'entryCount', -1) }
      : { key: 'E', label: 'Entry', value: p => p.entryCount ?? 0, plus: p => handleEntryChange(p.id, 'entryCount', 1), minus: p => handleEntryChange(p.id, 'entryCount', -1) },
    ...(eqER ? [] : [{ key: 'R', label: 'Re-entry', value: (p: any) => p.reentryCount ?? 0, plus: (p: any) => handleEntryChange(p.id, 'reentryCount', 1), minus: (p: any) => handleEntryChange(p.id, 'reentryCount', -1) }]),
    ...(hasAddon ? [{ key: 'A', label: 'Add-on', value: (p: any) => p.addonCount ?? 0, plus: (p: any) => handleEntryChange(p.id, 'addonCount', 1), minus: (p: any) => handleEntryChange(p.id, 'addonCount', -1) }] : []),
  ]
  const twoCol = fields.length <= 2

  // ── Render ─────────────────────────────────────────────────────────────────
  return (<>
      <AppleSheet open onClose={onClose} zIndex={zIndex} maxWidth={480} maxHeightVh={94} title="Players"
        confirm={{ onClick: handleSave, busy: isSaving }}>
          {loading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "48px 0" }}><Loader /></div>
          ) : error ? (
            <p role="alert" className="f-empty" style={{ color: '#C62828' }}>{error}</p>
          ) : (
            <>
              {/* 上の数字(Players・Re-entry・Add-on・Bust)。変えた分は「10/18→11/19」と赤で出す(2026-11-09) */}
              {(() => {
                const sum = (list: any[], f: string) => list.reduce((a, p) => a + (p[f] ?? 0), 0)
                const tE = sum(localPlayers, 'entryCount') + sum(localPlayers, 'reentryCount')
                const oE = sum(originalPlayers, 'entryCount') + sum(originalPlayers, 'reentryCount')
                const oBust = origBust ?? localBust
                const cells: { label: string; now: string; before: string }[] = [
                  { label: 'Players', now: `${tE - localBust}/${tE}`, before: `${oE - oBust}/${oE}` },
                  ...(eqER ? [] : [{ label: 'Re-entry', now: String(sum(localPlayers, 'reentryCount')), before: String(sum(originalPlayers, 'reentryCount')) }]),
                  ...(hasAddon ? [{ label: 'Add-on', now: String(sum(localPlayers, 'addonCount')), before: String(sum(originalPlayers, 'addonCount')) }] : []),
                ]
                return (
                  <div className="f-group" style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 12, padding: '10px 4px 10px 8px' }}>
                    <div style={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${cells.length}, 1fr)` }}>
                      {cells.map((c, i) => (
                        <div key={c.label} style={{ textAlign: 'center', minWidth: 0 }}>
                          <p className="tech-label" style={{ fontSize: 9, color: 'var(--label3)' }}>{c.label}</p>
                          <p className="tech-num" style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--label)', lineHeight: 1.25 }}>{c.now}</p>
                          {originalPlayers.length > 0 && c.before !== c.now && <p className="tech-num" style={{ fontSize: 9, fontWeight: 700, color: '#C62828', lineHeight: 1.1 }}>{c.before}→{c.now}</p>}
                        </div>
                      ))}
                    </div>
                    {/* Bust */}
                    <div style={{ display: 'flex', alignItems: 'center', boxShadow: '-1px 0 0 var(--hairline)', paddingLeft: 4 }}>
                      <StepButton kind="minus" label="バストを減らす" size={28} hit={40} disabled={localBust <= 0} onClick={() => handleTournamentBustChange(-1)} />
                      <div style={{ textAlign: 'center', minWidth: 34 }}>
                        <p className="tech-label" style={{ fontSize: 9, color: 'var(--label3)' }}>Bust</p>
                        <p className="tech-num" style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--label)', lineHeight: 1.25 }}>{localBust}</p>
                        {origBust !== null && origBust !== localBust && <p className="tech-num" style={{ fontSize: 9, fontWeight: 700, color: '#C62828', lineHeight: 1.1 }}>{origBust}→{localBust}</p>}
                      </div>
                      <StepButton kind="plus" label="バストを増やす" size={28} hit={40} onClick={() => handleTournamentBustChange(1)} />
                    </div>
                  </div>
                )
              })()}

              {/* 検索と仮プレイヤーの追加を 1 行に */}
              <div className="f-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', alignItems: 'center', gap: 12, padding: '2px 4px 2px 16px', marginBottom: 12 }}>
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="検索" aria-label="プレイヤーを検索" style={{ width: '100%' }} />
                <input value={newTempName} onChange={e => setNewTempName(e.target.value)} placeholder="仮プレイヤー名" aria-label="仮プレイヤー名"
                  onKeyDown={e => { if (e.key === 'Enter') addTempPlayer() }} style={{ width: '100%' }} />
                <button type="button" className="a-txt" onClick={addTempPlayer} aria-label="仮プレイヤーを追加">追加</button>
              </div>

              {/* プレイヤー。E と R が同じ大会は E だけ、アドオンが無い大会は A を出さない。
                   E・R・A を全部出すときは 1 列、それ以外は 2 列(2026-11-09) */}
              {allPlayers.length === 0 ? (
                <p className="f-empty">プレイヤーが見つかりません</p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: twoCol ? '1fr 1fr' : '1fr', gap: 8 }}>
                  {allPlayers.map(player => {
                    const preview = computePreview(player)
                    const extra = playerExtras[player.id]
                    const before = originalPlayers.find(p => p.id === player.id)
                    const entered = ((player.entryCount ?? 0) + (player.reentryCount ?? 0)) > 0
                    return (
                      <div key={player.id} style={{ background: entered || player.isTemp ? 'var(--paper)' : 'rgba(120,106,48,0.07)', borderRadius: 16, padding: '8px 8px 10px 10px', boxShadow: entered || player.isTemp ? '0 0 0 1px var(--hairline)' : 'none', minWidth: 0 }}>
                        {/* 名前の行 */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 24 }}>
                          {!player.isTemp && <PlayerAvatar src={player.iconUrl} size={24} />}
                          <span style={{ fontSize: 13, fontWeight: 700, color: entered || player.isTemp ? '#1C1C1E' : 'var(--label2)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{player.name}</span>
                          {player.isTemp && <span className="tech-label" style={{ fontSize: 9, color: 'var(--accent-ink)' }}>TEMP</span>}
                          {player.isTemp && (
                            <button type="button" aria-label="仮プレイヤーの操作" aria-haspopup="menu"
                              onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setTempMenu({ id: player.id, top: Math.min(r.bottom + 4, window.innerHeight - 120), right: Math.max(12, document.documentElement.clientWidth - r.right) }) }}
                              style={{ width: 36, height: 32, margin: '-4px -4px -4px 0', background: 'none', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--label2)' }}>
                              <FiMoreHorizontal size={18} />
                            </button>
                          )}
                        </div>

                        {/* 残高(1 行・小さく)。変わるときは → のあとに確定後の残高 */}
                        {!player.isTemp && extra && (
                          <p className="tech-num" style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexWrap: 'wrap', fontSize: 10, color: 'var(--label2)', margin: '4px 0 4px', lineHeight: 1.3 }}>
                            <span style={{ fontWeight: 700, color: 'var(--accent-ink)' }}>BR</span>
                            <span style={{ fontWeight: 700, color: '#1C1C1E' }}>{fmtChip(extra.currentBalance, chipUnit, chipUnitBefore)}</span>
                            {preview && preview.totalPurchase > 0 && <span style={{ fontWeight: 700, color: '#1E7B34' }}>+{fmtChip(preview.totalPurchase, chipUnit, chipUnitBefore)}</span>}
                            {preview && preview.netFee !== 0 && <span style={{ fontWeight: 700, color: preview.netFee > 0 ? '#1E7B34' : '#C62828' }}>{preview.netFee > 0 ? '+' : ''}{fmtChip(preview.netFee, chipUnit, chipUnitBefore)}</span>}
                            {preview && <><span>→</span><span style={{ fontWeight: 700, color: preview.finalBalance < 0 ? '#C62828' : '#1C1C1E' }}>{fmtChip(preview.finalBalance, chipUnit, chipUnitBefore)}</span></>}
                          </p>
                        )}

                        {/* 増減。数の下に、変えた分を「0→1」と赤で */}
                        <div style={{ display: 'grid', gridTemplateColumns: twoCol ? '1fr' : `repeat(${fields.length}, 1fr)`, gap: 0 }}>
                          {fields.map(f => {
                            const now = f.value(player)
                            const was = before ? f.value(before) : 0
                            return (
                              <div key={f.key} style={{ display: 'flex', alignItems: 'center', justifyContent: twoCol ? 'space-between' : 'center', gap: 4 }}>
                                <span className="tech-label" style={{ fontSize: 9, color: 'var(--label2)', width: 12 }}>{f.key}</span>
                                <StepButton kind="minus" label={`${f.label}を減らす`} size={24} hit={30} disabled={now <= 0} onClick={() => f.minus(player)} />
                                <span style={{ position: 'relative', minWidth: 22, textAlign: 'center' }}>
                                  <span className="tech-num" style={{ fontSize: 14, fontWeight: 800, color: '#1C1C1E' }}>{now}</span>
                                  {now !== was && <span className="tech-num" style={{ position: 'absolute', left: '50%', top: '100%', transform: 'translateX(-50%)', fontSize: 9, fontWeight: 700, color: '#C62828', whiteSpace: 'nowrap', lineHeight: 1 }}>{was}→{now}</span>}
                                </span>
                                <StepButton kind="plus" label={`${f.label}を増やす`} size={24} hit={30} onClick={() => f.plus(player)} />
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

            </>
          )}
      </AppleSheet>

      {/* 仮プレイヤーの操作 */}
      <Popover open={!!tempMenu} onClose={() => setTempMenu(null)} label="仮プレイヤーの操作" origin="calc(100% - 16px) top" zIndex={zIndex + 10} style={{ top: tempMenu?.top, right: tempMenu?.right }}>
        <div className="a-menu" style={{ minWidth: 200 }}>
          <button type="button" className="f-row" onClick={() => { const id = tempMenu?.id; setTempMenu(null); if (id) renameTempPlayer(id) }}><span className="f-l">名前を変更</span><FiEdit2 size={17} /></button>
          <button type="button" className="f-row is-red" onClick={() => { const id = tempMenu?.id; setTempMenu(null); if (id) deleteTempPlayer(id) }}><span className="f-l">削除</span><FiTrash2 size={17} /></button>
        </div>
      </Popover>

      <AppleDialog open={!!renaming} onClose={() => setRenaming(null)} zIndex={zIndex + 2000} title="仮プレイヤーの名前"
        actions={[
          { label: 'キャンセル', onClick: () => setRenaming(null) },
          { label: '保存', kind: 'main', disabled: !renaming?.name.trim(), onClick: submitRename },
        ]}>
        <input autoFocus value={renaming?.name ?? ''} maxLength={30} aria-label="仮プレイヤーの名前"
          onChange={e => setRenaming(r => r && { ...r, name: e.target.value })}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) submitRename() }}
          style={{ width: '100%', height: 48, marginTop: 16, padding: '0 16px', fontSize: 16 }} />
      </AppleDialog>

      <AppleDialog open={!!insufficientAlert} onClose={() => setInsufficientAlert(null)} zIndex={zIndex + 2000}
        title="所持バンクロール不足" message="会計をしてください"
        actions={[
          { label: 'キャンセル', onClick: () => setInsufficientAlert(null) },
          { label: '確認', kind: 'main', onClick: confirmInsufficientPurchase },
        ]} />
  </>)
}

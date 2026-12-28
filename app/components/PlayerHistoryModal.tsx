"use client"

import AppleSheet from "@/components/AppleSheet"
import AppleDialog from "@/components/AppleDialog"
import { useEffect, useState } from "react"
import { collection, query, where, onSnapshot, getDocs, writeBatch, doc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { FiArrowUp, FiArrowDown, FiTrash2 } from "react-icons/fi"
import ChipDisclaimer from "@/components/ChipDisclaimer"

type Transaction = {
  id: string
  amount: number
  createdAt?: any
  direction: "add" | "subtract"
  type: string
  comment?: string
}

type Props = {
  playerId: string
  /** 残高の入れ物(系列店なら balanceGroupId、なければ店舗 ID) */
  storeId: string
  /** 履歴を探す店舗(この店。系列店なら同じグループの店すべて)。省略すると storeId だけ */
  storeIds?: string[]
  playerName?: string
  chipUnit?: string
  chipUnitBefore?: boolean
  onClose: () => void
}

function formatDate(ts: any) {
  if (!ts) return "—"
  if (typeof ts.seconds === "number") {
    const d = new Date(ts.seconds * 1000)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}  ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  return "—"
}

function formatType(type: string, comment?: string) {
  switch (type) {
    case "manual_adjustment":
    case "manual_adjustment_net_gain": return comment ? `手動調整：${comment}` : "手動調整"
    case "deposit_approved_purchase":  return "預入（購入）"
    case "deposit_approved_pure_increase": return "預入（純増）"
    case "withdraw_approved":          return "引き出し"
    case "withdraw_request":           return "引き出し申請"
    case "store_buyin":                return "バイイン"
    case "store_cashout":              return "キャッシュアウト"
    case "store_chip_purchase":        return "チップ購入"
    case "store_tournament_entry":     return "エントリー"
    case "store_tournament_reentry":   return "リエントリー"
    case "store_tournament_addon":     return "アドオン"
    case "tournament_payout":          return "プライズ"
    case "other":                      return comment ?? "その他"
    default:                           return type
  }
}

function formatSubtype(type: string) {
  if (type.startsWith("store_tournament") || type === "tournament_payout") return "Tournament"
  if (type.startsWith("store_")) return "Ring Game"
  if (type.startsWith("deposit_") || type.startsWith("withdraw")) return "Transfer"
  return "Manual"
}

function fmtChip(amount: number, unit?: string, before?: boolean): string {
  if (!unit) return amount.toLocaleString()
  return before ? `${unit}${amount.toLocaleString()}` : `${amount.toLocaleString()}${unit}`
}

export default function PlayerHistoryModal({ playerId, storeId, storeIds, playerName, chipUnit, chipUnitBefore, onClose }: Props) {
  // 下から出る画面を指で下に引いて閉じられるように(見た目は元のまま)
  const [history, setHistory] = useState<Transaction[]>([])
  const [wipeConfirmOpen, setWipeConfirmOpen] = useState(false)
  const [wiping, setWiping] = useState(false)
  const [wipeError, setWipeError] = useState("")
  const [loadError, setLoadError] = useState("")

  useEffect(() => {
    if (!playerId || !storeId) return
    // 以前は「並べ替え(orderBy createdAt)」付きで読んでいて、それに要る索引がプロジェクトに無く、
    // 読み込みが失敗して 0 件に見えていた(失敗も画面に出ていなかった。2026-11-10)。
    // 並べ替えはこちらで行い、索引の要らない読み方にする。系列店は同じグループの店の記録も出す
    const ids = Array.from(new Set((storeIds && storeIds.length > 0 ? storeIds : [storeId]).filter(Boolean))).slice(0, 30)
    const q = query(
      collection(db, "transactions"),
      where("playerId", "==", playerId),
      ids.length === 1 ? where("storeId", "==", ids[0]) : where("storeId", "in", ids),
    )
    const toMs = (t: any) => (typeof t?.toMillis === "function" ? t.toMillis() : typeof t?.seconds === "number" ? t.seconds * 1000 : 0)
    const unsub = onSnapshot(q, snap => {
      const list: Transaction[] = []
      snap.forEach(doc => list.push({ id: doc.id, ...(doc.data() as Omit<Transaction, "id">) }))
      // 書いた直後は createdAt がまだ無い(サーバーの時刻待ち)ので、一番上に置く
      list.sort((a, b) => (toMs(b.createdAt) || Number.MAX_SAFE_INTEGER) - (toMs(a.createdAt) || Number.MAX_SAFE_INTEGER))
      setHistory(list)
      setLoadError("")
    }, () => setLoadError("履歴を読み込めませんでした"))
    return () => unsub()
  }, [playerId, storeId, (storeIds ?? []).join(",")])

  // 履歴とバンクロールをまとめて削除（個別削除は不可・全削除のみ）。
  // balance/netGainを同時にリセットすることで、チップ増減グラフとの不整合を防ぐ。
  const wipeHistoryAndBalance = async () => {
    setWiping(true)
    setWipeError("")
    try {
      const snap = await getDocs(
        query(collection(db, "transactions"), where("playerId", "==", playerId),
          (storeIds && storeIds.length > 1) ? where("storeId", "in", storeIds.slice(0, 30)) : where("storeId", "==", storeIds?.[0] ?? storeId))
      )
      const docs = snap.docs
      const CHUNK = 450
      for (let i = 0; i < docs.length; i += CHUNK) {
        const batch = writeBatch(db)
        docs.slice(i, i + CHUNK).forEach(d => batch.delete(d.ref))
        if (i + CHUNK >= docs.length) {
          batch.set(doc(db, "users", playerId, "storeBalances", storeId), { balance: 0, netGain: 0 }, { merge: true })
        }
        await batch.commit()
      }
      if (docs.length === 0) {
        await writeBatch(db)
          .set(doc(db, "users", playerId, "storeBalances", storeId), { balance: 0, netGain: 0 }, { merge: true })
          .commit()
      }
      setWipeConfirmOpen(false)
      onClose()
    } catch {
      setWipeError("削除中にエラーが発生しました")
    } finally {
      setWiping(false)
    }
  }

  return (<>
    <AppleSheet open onClose={onClose} zIndex={200} maxWidth={480} title="チップ履歴" subtitle={`${playerName ? `${playerName}・` : ''}${history.length}件`}
      footer={
        <button type="button" className="a-cap" style={{ color: '#C62828' }} onClick={() => setWipeConfirmOpen(true)}>
          <FiTrash2 size={16} />履歴とチップを全て削除
        </button>
      }>
      <ChipDisclaimer className="mb-4 text-center" />
      {history.length === 0 ? (
        <p className="f-empty" style={loadError ? { color: '#C62828' } : undefined}>
          {loadError || '履歴なし'}<br />{loadError ? '時間をおいて開き直してください' : '取引が記録されると表示されます'}
        </p>
      ) : (
        <div className="f-group">
          {history.map(item => {
            const isAdd = item.direction === "add"
            return (
              <div key={item.id} className="f-row has-ico">
                <span className="f-i" style={{ color: isAdd ? 'var(--accent-ink)' : 'var(--label3)' }}>{isAdd ? <FiArrowUp size={18} aria-label="増" /> : <FiArrowDown size={18} aria-label="減" />}</span>
                <span className="f-l" style={{ fontSize: 14 }}>{formatType(item.type, item.comment)}<small className="tech-num">{formatSubtype(item.type)}　{formatDate(item.createdAt)}</small></span>
                <b className="f-v" style={{ flexShrink: 0, fontSize: 15, color: isAdd ? 'var(--accent-ink)' : 'var(--label2)' }}>
                  {(item.amount ?? 0) === 0 ? '' : isAdd ? '+' : '−'}{fmtChip(item.amount ?? 0, chipUnit, chipUnitBefore)}
                </b>
              </div>
            )
          })}
        </div>
      )}
    </AppleSheet>
    <AppleDialog open={wipeConfirmOpen} onClose={() => setWipeConfirmOpen(false)} dismissible={!wiping} zIndex={400}
      title={`${playerName ?? 'このプレイヤー'}の履歴を全て削除しますか？`}
      message={<>チップ履歴（{history.length}件）と所持チップ・純増値が全て0になります。この操作は取り消せません。
        {wipeError && <span role="alert" style={{ display: 'block', marginTop: 8, fontWeight: 600, color: '#C62828' }}>{wipeError}</span>}</>}
      actions={[
        { label: 'キャンセル', onClick: () => setWipeConfirmOpen(false), disabled: wiping },
        { label: wiping ? '削除中...' : '完全に削除する', kind: 'danger', onClick: wipeHistoryAndBalance, disabled: wiping },
      ]} />
  </>)
}

'use client'

/**
 * 店舗が QR を読んだあとの画面(オーナー指定・2026-11-09)。
 * Player 画面(PlayerManageModal)と同じ書き方・同じ決まりで、開催中の大会をすべて 1 つの画面に並べ、右上の ✓ でまとめて確定する。
 * 別の画面は重ねない(残高不足の確認だけは小さな確認を出す。Player 画面と同じ)。
 * - エントリーとリエントリーの金額・スタックが同じ大会は E だけ(+ はエントリーとして記録、− はリエントリーから減らす)
 * - アドオンの金額もスタックも無い大会は A を出さない
 * - 変えた数は「0→1」と赤で出す。Bust も同じ
 * 記録の付け方は lib/quickEntry.ts(Player 画面の保存と同じ)。入店していない人は ✓ で入店も行う。
 */

import { useEffect, useState } from 'react'
import { FiLogIn, FiLogOut } from 'react-icons/fi'
import AppleSheet from '@/components/AppleSheet'
import ConfirmDialog, { type ConfirmRequest } from '@/components/ConfirmDialog'
import Loader from '@/components/Loader'
import PlayerAvatar from '@/components/PlayerAvatar'
import StepButton from '@/components/StepButton'
import { commitQuick, type QuickAction } from '@/lib/quickEntry'
import { showToast } from '@/lib/toast'

type Counts = { entry: number; reentry: number; addon: number }
type Draft = Counts & { bust: number; buys: Counts }
const EMPTY: Draft = { entry: 0, reentry: 0, addon: 0, bust: 0, buys: { entry: 0, reentry: 0, addon: 0 } }

export type QrSheetPlayer = { uid: string; name: string; iconUrl?: string; inStore: boolean; balance: number; loading?: boolean }

function fmt(n: number, unit?: string, before?: boolean) {
  if (!unit || unit === '単位なし') return n.toLocaleString()
  return before !== false ? `${unit}${n.toLocaleString()}` : `${n.toLocaleString()}${unit}`
}

export default function QrPlayerSheet({ player, tournaments, entriesLive, storeId, balanceGroupId, chipUnit, chipUnitBefore, busy, onClose, onCheckIn, onCheckOut, waitLoad }: {
  player: QrSheetPlayer | null
  tournaments: any[]
  entriesLive: Record<string, Record<string, Counts>>
  storeId: string
  balanceGroupId: string
  chipUnit?: string
  chipUnitBefore?: boolean
  busy: boolean
  onClose: () => void
  onCheckIn: () => Promise<void>
  onCheckOut: () => Promise<void>
  /** 初めての人の読み込みを待つ */
  waitLoad: () => Promise<void>
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)
  const [saving, setSaving] = useState(false)
  // 別の人を読んだら下書きを消す
  useEffect(() => { setDrafts({}) }, [player?.uid])

  const base = (tid: string): Counts => (player && entriesLive[tid]?.[player.uid]) || { entry: 0, reentry: 0, addon: 0 }
  const d = (tid: string) => drafts[tid] ?? EMPTY
  const fee = (t: any, k: keyof Counts) => Number(t[`${k}Fee`] ?? 0)

  // 確定後の残高(Player 画面の BR の表示と同じ考え方)
  const delta = tournaments.reduce((sum, t) => {
    const x = d(t.id)
    return sum + (['entry', 'reentry', 'addon'] as const).reduce((s, k) => s + x.buys[k] * fee(t, k) - x[k] * fee(t, k), 0)
  }, 0)
  const purchase = tournaments.reduce((sum, t) => { const x = d(t.id); return sum + (['entry', 'reentry', 'addon'] as const).reduce((s, k) => s + x.buys[k] * fee(t, k), 0) }, 0)
  const virtual = (player?.balance ?? 0) + delta
  const dirty = Object.values(drafts).some(x => x.entry || x.reentry || x.addon || x.bust)

  const bump = (tid: string, k: keyof Counts | 'bust', n: number, buy = false) =>
    setDrafts(m => {
      const x = m[tid] ?? EMPTY
      const next: Draft = { ...x, buys: { ...x.buys }, [k]: x[k] + n }
      if (buy && k !== 'bust') next.buys[k] += 1
      // 減らしたとき、その場の会計の分も戻す
      if (n < 0 && k !== 'bust' && next.buys[k] > Math.max(0, next[k])) next.buys[k] = Math.max(0, next[k])
      return { ...m, [tid]: next }
    })

  const plus = (t: any, k: keyof Counts) => {
    const f = fee(t, k)
    if (f > 0 && virtual < f) {
      setConfirm({ title: '所持バンクロール不足', message: '会計をしてください', action: '確認', run: () => bump(t.id, k, 1, true) })
      return
    }
    bump(t.id, k, 1)
  }

  const save = async () => {
    if (!player || saving) return
    if (!dirty) { onClose(); return }
    setSaving(true)
    try {
      if (player.loading) await waitLoad()
      const entering = Object.values(drafts).some(x => x.entry > 0 || x.reentry > 0 || x.addon > 0)
      if (entering && !player.inStore) await onCheckIn()
      for (const t of tournaments) {
        const x = drafts[t.id]
        if (!x) continue
        for (const k of ['entry', 'reentry', 'addon'] as const) {
          const n = x[k]
          for (let i = 0; i < Math.abs(n); i++) {
            await commitQuick({ storeId, balanceGroupId, tournamentId: t.id, playerId: player.uid, playerName: player.name, action: k as QuickAction, fee: fee(t, k), withPurchase: n > 0 && i < x.buys[k] }, n > 0 ? 1 : -1)
          }
        }
        for (let i = 0; i < Math.abs(x.bust); i++) {
          await commitQuick({ storeId, balanceGroupId, tournamentId: t.id, playerId: player.uid, playerName: player.name, action: 'bust', fee: 0 }, x.bust > 0 ? 1 : -1)
        }
      }
      onClose()
    } catch {
      showToast('保存できませんでした')
    } finally { setSaving(false) }
  }

  return (
    <>
      <AppleSheet open={!!player} onClose={onClose} maxWidth={480} maxHeightVh={94}
        title="Players" confirm={{ onClick: () => void save(), busy: saving }}>
        {player && (
          <div style={{ paddingBottom: 16 }}>
            {/* プレイヤー: 名前・入店・残高(確定後の残高も) */}
            <div className="f-group" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, marginBottom: 12 }}>
              <PlayerAvatar src={player.iconUrl} size={44} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 17, fontWeight: 700, color: 'var(--label)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{player.loading ? '読み込み中' : player.name || '名前未設定'}</p>
                <p className="tech-num" style={{ display: 'flex', alignItems: 'baseline', gap: '0 4px', flexWrap: 'wrap', fontSize: 12, color: 'var(--label2)' }}>
                  <span className="tech-label" style={{ fontSize: 9, color: player.inStore ? '#1E7B34' : 'var(--label2)' }}>{player.loading ? 'LOADING' : player.inStore ? 'IN STORE' : 'NOT CHECKED IN'}</span>
                  <span style={{ fontWeight: 700, color: 'var(--accent-ink)' }}>BR</span>
                  <span style={{ fontWeight: 700, color: '#1C1C1E' }}>{fmt(player.balance, chipUnit, chipUnitBefore)}</span>
                  {purchase > 0 && <span style={{ fontWeight: 700, color: '#1E7B34' }}>+{fmt(purchase, chipUnit, chipUnitBefore)}</span>}
                  {delta - purchase !== 0 && <span style={{ fontWeight: 700, color: delta - purchase > 0 ? '#1E7B34' : '#C62828' }}>{delta - purchase > 0 ? '+' : ''}{fmt(delta - purchase, chipUnit, chipUnitBefore)}</span>}
                  {dirty && <><span>→</span><span style={{ fontWeight: 700, color: virtual < 0 ? '#C62828' : '#1C1C1E' }}>{fmt(virtual, chipUnit, chipUnitBefore)}</span></>}
                </p>
              </div>
              {player.loading ? <Loader size={24} /> : player.inStore ? (
                <button className="a-cap is-danger" style={{ minHeight: 44, padding: '0 16px', fontSize: 14 }} type="button" onClick={() => void onCheckOut()} disabled={busy}>
                  <FiLogOut size={13} /> 退店
                </button>
              ) : (
                <button className="a-cap" style={{ minHeight: 44, padding: '0 16px', fontSize: 14, color: '#1E7B34' }} type="button" onClick={() => void onCheckIn()} disabled={busy}>
                  <FiLogIn size={13} /> 入店
                </button>
              )}
            </div>

            {tournaments.length === 0 && <p className="f-empty">開催中のトーナメントはありません</p>}
            {!player.loading && !player.inStore && tournaments.length > 0 && (
              <p className="f-note" style={{ margin: '0 16px 12px' }}>エントリー等を右上のチェックで確定すると、入店も同時にします。</p>
            )}

            <div className={tournaments.length ? 'f-group' : undefined}>
              {tournaments.map((t, ti) => {
                const b = base(t.id), x = d(t.id)
                const eqER = Number(t.entryFee ?? 0) === Number(t.reentryFee ?? 0) && Number(t.entryStack ?? 0) === Number(t.reentryStack ?? 0)
                const hasAddon = Number(t.addonFee ?? 0) > 0 || Number(t.addonStack ?? 0) > 0
                const now = { entry: b.entry + x.entry, reentry: b.reentry + x.reentry, addon: b.addon + x.addon }
                type F = { key: string; label: string; was: number; now: number; plus: () => void; minus: () => void }
                const fields: F[] = [
                  eqER
                    ? { key: 'E', label: 'Entry', was: b.entry + b.reentry, now: now.entry + now.reentry, plus: () => plus(t, 'entry'), minus: () => (now.reentry > 0 ? bump(t.id, 'reentry', -1) : bump(t.id, 'entry', -1)) }
                    : { key: 'E', label: 'Entry', was: b.entry, now: now.entry, plus: () => plus(t, 'entry'), minus: () => bump(t.id, 'entry', -1) },
                  ...(eqER ? [] : [{ key: 'R', label: 'Re-entry', was: b.reentry, now: now.reentry, plus: () => plus(t, 'reentry'), minus: () => bump(t.id, 'reentry', -1) }]),
                  ...(hasAddon ? [{ key: 'A', label: 'Add-on', was: b.addon, now: now.addon, plus: () => plus(t, 'addon'), minus: () => bump(t.id, 'addon', -1) }] : []),
                ]
                const bustWas = Number(t.bustCount ?? 0), bustNow = bustWas + x.bust
                return (
                  <div key={t.id} style={{ padding: '6px 4px 12px 16px', borderTop: ti ? '1px solid var(--hairline)' : 'none' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <p style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700, color: 'var(--label)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</p>
                      {/* Bust(大会全体の数。Player 画面と同じ) */}
                      <span className="tech-label" style={{ fontSize: 9, color: 'var(--label2)' }}>Bust</span>
                      <StepButton kind="minus" label="バストを減らす" size={28} hit={36} disabled={bustNow <= 0} onClick={() => bump(t.id, 'bust', -1)} />
                      <Num now={bustNow} was={bustWas} />
                      <StepButton kind="plus" label="バストを増やす" size={28} hit={36} onClick={() => bump(t.id, 'bust', 1)} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${fields.length}, 1fr)` }}>
                      {fields.map(f => (
                        <div key={f.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                          <span className="tech-label" style={{ fontSize: 9, color: 'var(--label2)', width: 12 }}>{f.key}</span>
                          <StepButton kind="minus" label={`${f.label}を減らす`} size={28} hit={36} disabled={f.now <= 0} onClick={f.minus} />
                          <Num now={f.now} was={f.was} />
                          <StepButton kind="plus" label={`${f.label}を増やす`} size={28} hit={36} onClick={f.plus} />
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </AppleSheet>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} zIndex={3000} />
    </>
  )
}

/** 数と、その下に変えた分(赤で「0→1」) */
function Num({ now, was }: { now: number; was: number }) {
  return (
    <span style={{ position: 'relative', minWidth: 22, textAlign: 'center' }}>
      <span className="tech-num" style={{ fontSize: 17, fontWeight: 700, color: 'var(--label)' }}>{now}</span>
      {now !== was && <span className="tech-num" style={{ position: 'absolute', left: '50%', top: '100%', transform: 'translateX(-50%)', fontSize: 9, fontWeight: 700, color: '#C62828', whiteSpace: 'nowrap', lineHeight: 1 }}>{was}→{now}</span>}
    </span>
  )
}

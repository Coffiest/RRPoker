'use client'

/**
 * 「終了時刻までに終わらせる」の画面(オーナー指定・2026-12-23)。計算は lib/fitEndTime.ts。
 * 終わってほしい時刻(あと○分 / ○時○分まで)を入れると、次のレベルから先の時間を作り直した案を出す。
 * 左に今のブラインド、→、右に直したあとの時間(金の太字)。右の時間はその場で直せる。
 * ブレイクの長さを直すと、計算し直す(直したレベルの時間は消える)。
 * 確定すると、今のレベルの次のレベルから新しい表になる(今のレベルの残り時間は変えない)。
 */
import { useEffect, useMemo, useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { FiArrowRight, FiX } from 'react-icons/fi'
import AppleSheet from '@/components/AppleSheet'
import { RingButton } from '@/components/BackButton'
import { db } from '@/lib/firebase'
import { getServerNow } from '@/lib/serverClock'
import { totalChipsOf, msToClock } from '@/lib/endEstimate'
import { clockToMs, fitToEndTime, minutesThrough, END_BB, type FitLevel } from '@/lib/fitEndTime'
import { levelNumberAt } from '@/lib/waitingLevel'
import { showToast } from '@/lib/toast'
import { hapticAction } from '@/lib/haptics'

type Props = {
  open: boolean
  onClose: () => void
  storeId: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 店舗ホームの大会の一覧の 1 件(型の無いまとまり)
  t: any
  /** 大会の表(待機レベルも含め、currentLevelIndex が指す並びのまま) */
  levels: FitLevel[]
  /** 今のレベルの位置と残り秒(押した時点の値) */
  getLive: () => { levelIndex: number; remainingSec: number }
}

const fmt = (n: number | null | undefined) => (typeof n === 'number' ? n.toLocaleString('en-US') : '-')

export default function FitEndTimeSheet({ open, onClose, storeId, t, levels, getLive }: Props) {
  const [mode, setMode] = useState<'after' | 'by'>('after')
  const [hours, setHours] = useState('1')
  const [mins, setMins] = useState('30')
  const [clock, setClock] = useState('')
  const [breaks, setBreaks] = useState<Record<number, number>>({})
  const [edits, setEdits] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState(false)
  // 計算の基準の「今」。入力を変えたときだけ取り直す(毎秒は動かさない。電池)
  const [now, setNow] = useState(() => getServerNow())
  const [live, setLive] = useState(() => getLive())

  useEffect(() => {
    if (!open) return
    setNow(getServerNow()); setLive(getLive()); setBreaks({}); setEdits({})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const refreshNow = () => { setNow(getServerNow()); setLive(getLive()) }

  const totalChips = totalChipsOf({
    totalEntry: t.entry, totalReentry: t.reentry, totalAddon: t.addon,
    entryStack: t.entryStack, reentryStack: t.reentryStack, addonStack: t.addonStack,
  })
  const alive = Math.max(0, (t.entry ?? 0) + (t.reentry ?? 0) - (t.bustCount ?? 0))

  const targetMs = useMemo(() => {
    if (mode === 'by') return clockToMs(clock, now)
    const h = Number(hours) || 0, m = Number(mins) || 0
    const total = h * 60 + m
    return total > 0 ? now + total * 60_000 : null
  }, [mode, hours, mins, clock, now])

  const result = useMemo(() => {
    if (targetMs === null) return null
    return fitToEndTime({ levels, currentIdx: live.levelIndex, currentRemainingSec: live.remainingSec, totalChips, nowMs: now, targetMs, breakOverrides: breaks })
  }, [levels, live, totalChips, now, targetMs, breaks])

  // 手で直した時間を入れた最終の表
  const finalLevels = useMemo(() => {
    if (!result || 'error' in result) return null
    return result.levels.map((l, i) => {
      const e = edits[i]
      if (e === undefined || l.type !== 'level') return l
      const n = Math.round(Number(e))
      return Number.isFinite(n) && n > 0 ? { ...l, duration: n } : l
    })
  }, [result, edits])

  const ok = result && !('error' in result) ? result : null
  const endAtMs = ok && finalLevels ? now + live.remainingSec * 1000 + minutesThrough(finalLevels, live.levelIndex + 1, ok.endIdx) * 60_000 : null
  const late = endAtMs !== null && targetMs !== null && endAtMs > targetMs

  const confirm = async () => {
    if (!finalLevels || saving) return
    // 押した瞬間にレベルが変わっていたら、計算し直してもらう(表の位置がずれるため)
    if (getLive().levelIndex !== live.levelIndex) { refreshNow(); showToast('レベルが変わったので計算し直しました。もう一度確認してください'); return }
    setSaving(true)
    try {
      const clean = finalLevels.map(l => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== undefined)))
      // この大会だけ表を変えた印(以後プリセットを編集してもこの大会の表は変えない。lib/presetSync.ts)
      await updateDoc(doc(db, 'stores', storeId, 'tournaments', t.id), { customBlindLevels: clean, blindsCustomized: true })
      hapticAction()
      showToast('次のレベルから新しいブラインドにしました')
      onClose()
    } catch (e) {
      console.error(e)
      showToast('保存できませんでした')
    } finally {
      setSaving(false)
    }
  }

  const errText = result && 'error' in result ? ({
    already: `今のレベルですでにヘッズのアベレージが ${END_BB}BB 以下です`,
    nochips: '卓のチップ数が分かりません(参加数とスタックを確認してください)',
    past: '今のレベルが終わるより後の時刻を入れてください',
    notfound: '終了レベルが見つかりません',
  } as const)[result.error] : null

  const segBtn = (m: 'after' | 'by', label: string) => (
    <button type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); refreshNow(); setEdits({}) }} style={{ minHeight: 44, fontSize: 14 }}>{label}</button>
  )
  const numIn = (v: string, set: (s: string) => void, label: string, max: number) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <input type="number" inputMode="numeric" min={0} max={max} value={v} aria-label={label}
        onChange={e => { set(e.target.value); refreshNow(); setEdits({}) }}
        className="tech-num" style={{ width: 72, height: 44, textAlign: 'center', fontSize: 16, fontWeight: 700 }} />
      <span style={{ fontSize: 13, color: 'var(--label2)' }}>{label}</span>
    </label>
  )

  const rows = ok && finalLevels ? finalLevels.map((l, i) => ({ l, i })).filter(({ i }) => i > live.levelIndex) : []

  return (
    <AppleSheet open={open} onClose={onClose} maxWidth={640} maxHeightVh={94} zIndex={300}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 17, fontWeight: 700, color: 'var(--label)', margin: 0 }}>終了時刻までに終わらせる</p>
            <p style={{ fontSize: 11, color: 'var(--label2)', margin: '4px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</p>
          </div>
          <RingButton label="閉じる" onClick={onClose} icon={<FiX />} />
        </div>
      }
      footer={
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
          <button type="button" className="rr-btn is-mute" style={{ minHeight: 48, fontSize: 14 }} onClick={onClose}>やめる</button>
          <button type="button" className="rr-btn is-solid" style={{ minHeight: 48, fontSize: 14 }} disabled={!finalLevels || saving} onClick={confirm}>
            {saving ? '保存中…' : '確定する'}
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 16 }}>
        {/* 今の状態 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, padding: 16, borderRadius: 12, background: 'var(--fill)' }}>
          {[['PLAYERS', fmt(alive)], ['AVERAGE', alive > 0 ? fmt(Math.floor(totalChips / alive)) : '-'], ['TOTAL CHIPS', fmt(totalChips)]].map(([k, v]) => (
            <div key={k}>
              <p className="tech-label" style={{ fontSize: 9, color: 'var(--label3)', margin: 0 }}>{k}</p>
              <p className="tech-num" style={{ fontSize: 15, fontWeight: 700, color: 'var(--label)', margin: '4px 0 0' }}>{v}</p>
            </div>
          ))}
        </div>

        {/* 終わってほしい時刻 */}
        <div className="rr-seg" role="tablist">{segBtn('after', 'あと○分で終了')}{segBtn('by', '○時○分までに終了')}</div>
        {mode === 'after' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            {numIn(hours, setHours, '時間', 24)}
            {numIn(mins, setMins, '分', 59)}
          </div>
        ) : (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="time" value={clock} aria-label="終了時刻" onChange={e => { setClock(e.target.value); refreshNow(); setEdits({}) }}
              className="tech-num" style={{ width: 160, height: 44, fontSize: 16, fontWeight: 700 }} />
            <span style={{ fontSize: 13, color: 'var(--label2)' }}>までに終了</span>
          </label>
        )}
        {targetMs !== null && (
          <p style={{ fontSize: 12, color: 'var(--label2)', margin: 0 }}>
            目標 <span className="tech-num" style={{ fontWeight: 700, color: 'var(--label)' }}>{msToClock(targetMs, t.date)}</span>
            {' '}・ 終了レベル = ヘッズのアベレージが {END_BB}BB 以下になる最初のレベル
          </p>
        )}

        {errText && <p style={{ fontSize: 13, color: '#C62828', margin: 0 }}>{errText}</p>}

        {ok && finalLevels && (
          <>
            <div style={{ padding: 16, borderRadius: 12, background: 'var(--fill)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ fontSize: 13, color: 'var(--label)', margin: 0 }}>
                終了レベル <b className="tech-num">Lv{levelNumberAt(finalLevels, ok.endIdx) ?? '-'}</b>
                <span className="tech-num" style={{ color: 'var(--label2)' }}> ({fmt(finalLevels[ok.endIdx].smallBlind)}/{fmt(finalLevels[ok.endIdx].bigBlind)})</span>
                ・ 次のレベルから <b className="tech-num">{ok.count}</b> レベル
              </p>
              <p style={{ fontSize: 13, color: 'var(--label)', margin: 0 }}>
                均等なら 1 レベル <span className="tech-num">{ok.perLevel > 0 ? ok.perLevel.toFixed(1) : '0'}</span> 分 → 基準 <b className="tech-num">{ok.base}</b> 分(序盤を長く・終盤を短く)
              </p>
              <p style={{ fontSize: 13, color: 'var(--label)', margin: 0 }}>
                終了予定 <b className="tech-num" style={{ fontSize: 15, color: late ? '#C62828' : 'var(--accent-ink)' }}>{endAtMs !== null ? msToClock(endAtMs, t.date) : '-'}</b>
              </p>
              {ok.impossible && (
                <p style={{ fontSize: 12, color: '#C62828', margin: 0 }}>全部 3 分にしても間に合いません。最速の案(全部 3 分)を出しています。</p>
              )}
              {!ok.impossible && late && (
                <p style={{ fontSize: 12, color: '#C62828', margin: 0 }}>手で直した時間だと、目標の時刻を過ぎます。</p>
              )}
            </div>

            <p className="tech-label" style={{ fontSize: 10, color: 'var(--label3)', margin: 0 }}>今 → 変更後(右の数字は直せる。ブレイクを直すと計算し直す)</p>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {rows.map(({ l, i }) => {
                const old = i < ok.originalLength ? levels[i] : null
                const isBreak = l.type === 'break'
                const isEnd = i === ok.endIdx
                const after = i > ok.endIdx
                const lv = levelNumberAt(finalLevels, i)
                const changed = !old || old.duration !== l.duration
                return (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 24px auto', alignItems: 'center', gap: 8, minHeight: 48, padding: '4px 0', borderBottom: '1px solid var(--sep)', opacity: after ? 0.7 : 1 }}>
                    <div style={{ minWidth: 0 }}>
                      <p className="tech-num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--label)', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {isBreak ? (l.rc ? 'RC BREAK' : 'BREAK') : `Lv${lv} ${fmt(l.smallBlind)}/${fmt(l.bigBlind)}`}
                        {isEnd && <span className="tech-label" style={{ fontSize: 9, color: 'var(--accent-ink)', marginLeft: 8 }}>END</span>}
                      </p>
                      <p style={{ fontSize: 11, color: 'var(--label3)', margin: '4px 0 0' }}>{old ? `${old.duration ?? 0} 分` : '新しく足す'}</p>
                    </div>
                    <FiArrowRight size={16} style={{ color: 'var(--label3)' }} />
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <input type="number" inputMode="numeric" min={isBreak ? 0 : 1} aria-label={isBreak ? 'ブレイクの分' : `Lv${lv} の分`}
                        value={isBreak ? String(l.duration ?? 0) : (edits[i] ?? String(l.duration ?? 0))}
                        onChange={e => {
                          const v = e.target.value
                          if (isBreak) { const n = Number(v); if (Number.isFinite(n) && n >= 0) { setBreaks(p => ({ ...p, [i]: n })); setEdits({}) } }
                          else setEdits(p => ({ ...p, [i]: v }))
                        }}
                        className="tech-num"
                        style={{ width: 64, height: 40, textAlign: 'center', fontSize: 16, fontWeight: 800, color: changed ? 'var(--accent-ink)' : 'var(--label)' }} />
                      <span style={{ fontSize: 12, color: 'var(--label2)' }}>分</span>
                    </label>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </AppleSheet>
  )
}

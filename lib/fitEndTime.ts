/**
 * 「終了時刻までに終わらせる」(オーナー指定・2026-12-23)。
 *
 * RC 後の大会で、終わってほしい時刻までに「終了レベル」まで進むよう、次のレベルから先の時間を作り直す。
 *
 * 1. 終了レベル = ヘッズアップのアベレージ(卓の合計チップ ÷ 2)が 7BB 以下になる最初のレベル。
 *    表に無ければ、傾斜テンプレート(lib/blindTemplate.ts)の続きでレベルを足して探す。
 * 2. 使える時間 = 終了時刻 − 今 − 今のレベルの残り − 間にあるブレイク(ブレイクは残す。長さは直せる)。
 *    これを次のレベル〜終了レベルの数で割り、1 レベルあたりの分を出す。
 * 3. その分を 3・5・7・8・10・12・15・20・25・30 分(以降 5 分刻み)のうち、超えない一番近い値にする。
 *    3 分でも間に合わないときは、全部 3 分の案を出して「間に合わない」と知らせる。
 * 4. 序盤を長く・終盤を短くする: 終盤のレベルを 1 段階下げ、浮いた時間と余りを、頭から順に 1 段階上げるのに使う
 *    (使い切るまで。2 段階上まで)。下げる数は残りのレベル数で決める(tailCount)。
 * 5. 終了レベルより後ろのレベルは、終盤と同じ時間にする。
 *
 * 今のレベル(とその前)は変えない。表の位置(currentLevelIndex)もずらさない。
 */
import { nextTemplateBlind } from '@/lib/blindTemplate'

export type FitLevel = {
  type: string
  smallBlind?: number | null
  bigBlind?: number | null
  ante?: number | null
  duration?: number | null
  rc?: boolean | null
  [key: string]: unknown
}

/** 1 レベルの時間の段(分)。30 分より上は 5 分刻み。 */
export const STEPS = [3, 5, 7, 8, 10, 12, 15, 20, 25, 30]

export function stepAt(i: number): number {
  if (i < STEPS.length) return STEPS[i]
  return 30 + (i - STEPS.length + 1) * 5
}

/** 分を超えない一番近い段の位置。3 分より短いときは -1。 */
export function floorStepIndex(min: number): number {
  if (!(min >= STEPS[0])) return -1
  let i = 0
  while (stepAt(i + 1) <= min + 1e-9) i++
  return i
}

/** 終盤で 1 段階下げるレベルの数(残りのレベル数 n から)。 */
export function tailCount(n: number): number {
  if (n >= 10) return 5
  if (n >= 4) return Math.floor(n / 2) // 4〜9: 後ろ半分(前と重ならない)
  if (n === 3) return 1 // 3: 最後の 1 つだけ下げ、前の 2 つに配る
  if (n === 2) return 1
  return 0 // 1 つだけなら調整しない
}

/** 終了レベルが 7BB 以下かどうか(合計チップ ÷ 2 ÷ BB ≤ 7)。 */
export const END_BB = 7
function isEndLevel(l: FitLevel, totalChips: number): boolean {
  return l.type === 'level' && (l.bigBlind ?? 0) > 0 && totalChips / 2 / (l.bigBlind as number) <= END_BB
}

export type FitInput = {
  /** 大会の表(待機レベルも含めた、currentLevelIndex が指す並びのまま) */
  levels: FitLevel[]
  currentIdx: number
  /** 今のレベルの残り秒 */
  currentRemainingSec: number
  totalChips: number
  nowMs: number
  targetMs: number
  /** ブレイクの長さを直したとき(表の位置 → 分) */
  breakOverrides?: Record<number, number>
}

export type FitResult = {
  /** 作り直した表(今のレベルまでは元のまま) */
  levels: FitLevel[]
  /** 元の表の長さ(これより後ろは足したレベル) */
  originalLength: number
  /** 終了レベルの位置 */
  endIdx: number
  /** 次のレベル〜終了レベルのレベル数 */
  count: number
  /** 計算した 1 レベルあたりの分(丸める前) */
  perLevel: number
  /** 丸めた基準の分 */
  base: number
  /** 3 分でも間に合わない */
  impossible: boolean
  /** 終了レベルが終わる予定の時刻(ミリ秒) */
  endAtMs: number
} | { error: 'already' | 'nochips' | 'past' | 'notfound' }

/** 表の位置 from 〜 to(含む)が終わるまでの分 */
export function minutesThrough(levels: FitLevel[], from: number, to: number): number {
  let s = 0
  for (let i = from; i <= to && i < levels.length; i++) s += levels[i]?.duration ?? 0
  return s
}

export function fitToEndTime(input: FitInput): FitResult {
  const { currentIdx, currentRemainingSec, totalChips, nowMs, targetMs } = input
  if (!(totalChips > 0)) return { error: 'nochips' }
  if (!(targetMs > nowMs + currentRemainingSec * 1000)) return { error: 'past' }
  const cur = input.levels[currentIdx]
  if (cur && isEndLevel(cur, totalChips)) return { error: 'already' }

  const levels: FitLevel[] = input.levels.map(l => ({ ...l }))
  const originalLength = levels.length
  for (const [k, v] of Object.entries(input.breakOverrides ?? {})) {
    const i = Number(k)
    if (i > currentIdx && levels[i]?.type === 'break' && Number.isFinite(v) && v >= 0) levels[i].duration = Math.round(v)
  }

  // 1. 終了レベルを探す。無ければ傾斜テンプレートで足す
  let endIdx = levels.findIndex((l, i) => i > currentIdx && isEndLevel(l, totalChips))
  if (endIdx < 0) {
    const first = levels.find(l => l.type === 'level' && (l.bigBlind ?? 0) > 0)
    const last = [...levels].reverse().find(l => l.type === 'level' && (l.bigBlind ?? 0) > 0)
    if (!last) return { error: 'notfound' }
    let bb = last.bigBlind as number
    for (let n = 0; n < 80 && endIdx < 0; n++) {
      const nx = nextTemplateBlind(bb, first?.bigBlind ?? undefined)
      if (!(nx.bb > bb)) break
      bb = nx.bb
      levels.push({ type: 'level', smallBlind: nx.sb, bigBlind: nx.bb, ante: nx.bb, duration: last.duration ?? 10 })
      if (isEndLevel(levels[levels.length - 1], totalChips)) endIdx = levels.length - 1
    }
    if (endIdx < 0) return { error: 'notfound' }
  }

  // 2. 使える時間と 1 レベルあたりの分
  const targets: number[] = []
  let breakMin = 0
  for (let i = currentIdx + 1; i <= endIdx; i++) {
    if (levels[i].type === 'level') targets.push(i)
    else breakMin += levels[i].duration ?? 0
  }
  const count = targets.length
  const available = (targetMs - nowMs) / 60_000 - currentRemainingSec / 60 - breakMin
  const perLevel = count > 0 ? available / count : 0

  // 3. 段に丸める(超えない一番近い段)
  let bi = floorStepIndex(perLevel)
  const impossible = bi < 0
  if (impossible) bi = 0
  const base = stepAt(bi)
  const dur = targets.map(() => base)

  // 4. 終盤を 1 段階下げ、浮いた時間 + 余りを頭から 1 段階ずつ上げるのに使う
  if (!impossible && bi > 0 && count > 1) {
    const k = tailCount(count)
    const low = stepAt(bi - 1)
    for (let j = count - k; j < count; j++) dur[j] = low
    let pool = available - dur.reduce((s, d) => s + d, 0)
    const headEnd = count - k
    for (let up = 1; up <= 2; up++) {
      for (let j = 0; j < headEnd; j++) {
        const next = stepAt(bi + up)
        const cost = next - dur[j]
        if (dur[j] !== stepAt(bi + up - 1) || cost > pool + 1e-9) continue
        dur[j] = next
        pool -= cost
      }
    }
  }
  targets.forEach((idx, j) => { levels[idx].duration = dur[j] })

  // 5. 終了レベルより後ろは終盤と同じ時間
  const tail = dur[dur.length - 1] ?? base
  for (let i = endIdx + 1; i < levels.length; i++) if (levels[i].type === 'level') levels[i].duration = tail

  const endAtMs = nowMs + currentRemainingSec * 1000 + minutesThrough(levels, currentIdx + 1, endIdx) * 60_000
  return { levels, originalLength, endIdx, count, perLevel, base, impossible, endAtMs }
}

/** "HH:MM" を、今より後の一番近いその時刻(ミリ秒)に。今より前なら翌日。 */
export function clockToMs(hhmm: string, nowMs: number): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim())
  if (!m) return null
  const h = Number(m[1]), mi = Number(m[2])
  if (h > 23 || mi > 59) return null
  const d = new Date(nowMs)
  d.setHours(h, mi, 0, 0)
  let t = d.getTime()
  if (t <= nowMs) t += 86_400_000
  return t
}

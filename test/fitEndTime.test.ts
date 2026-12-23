import { describe, it, expect } from 'vitest'
import { fitToEndTime, floorStepIndex, stepAt, tailCount, clockToMs } from '@/lib/fitEndTime'

const L = (bb: number, d = 20) => ({ type: 'level', smallBlind: bb / 2, bigBlind: bb, ante: bb, duration: d })
const B = (d = 10) => ({ type: 'break', duration: d })

describe('段', () => {
  it('超えない一番近い段', () => {
    expect(stepAt(floorStepIndex(11))).toBe(10)
    expect(stepAt(floorStepIndex(12))).toBe(12)
    expect(stepAt(floorStepIndex(34))).toBe(30)
    expect(stepAt(floorStepIndex(47))).toBe(45)
    expect(floorStepIndex(2.9)).toBe(-1)
  })
  it('終盤を下げる数', () => {
    expect([1, 2, 3, 4, 6, 9, 10, 20].map(tailCount)).toEqual([0, 1, 1, 2, 3, 4, 5, 5])
  })
})

describe('fitToEndTime', () => {
  // 合計 140000 → ヘッズのアベレージ 70000。BB 10000 で 7BB
  const levels = [L(100), L(200), ...[300, 400, 600, 800, 1000, 1500, 2000, 3000, 4000, 6000, 10000, 15000].map(b => L(b))]
  const now = 0
  it('オーナーの例: 10 分 → 終盤 5 つを 8 分、頭 5 つを 12 分', () => {
    // 次のレベル(index 2)〜 BB 10000(index 12)= 11 レベル。11 × 10 = 110 分 + 今の残り 5 分
    const r = fitToEndTime({ levels, currentIdx: 1, currentRemainingSec: 300, totalChips: 140000, nowMs: now, targetMs: (5 + 110) * 60000 })
    if ('error' in r) throw new Error(r.error)
    expect(r.endIdx).toBe(12)
    expect(r.count).toBe(11)
    expect(r.base).toBe(10)
    const d = r.levels.slice(2, 13).map(l => l.duration)
    expect(d).toEqual([12, 12, 12, 12, 12, 10, 8, 8, 8, 8, 8])
    expect(r.endAtMs).toBeLessThanOrEqual((5 + 110) * 60000)
    expect(r.levels[13].duration).toBe(8) // 終了レベルより後ろは終盤と同じ
    expect(r.levels[0].duration).toBe(20) // 今のレベルまでは変えない
    expect(r.levels[1].duration).toBe(20)
  })
  it('必ず終了時刻までに終わる', () => {
    for (let target = 40; target < 400; target += 7) {
      const r = fitToEndTime({ levels, currentIdx: 1, currentRemainingSec: 300, totalChips: 140000, nowMs: now, targetMs: target * 60000 })
      if ('error' in r) throw new Error(r.error)
      if (!r.impossible) expect(r.endAtMs).toBeLessThanOrEqual(target * 60000)
    }
  })
  it('ブレイクは残して時間から引く・短くできる', () => {
    const lv = [L(100), L(200), B(15), L(400), L(800), L(1600)]
    const r = fitToEndTime({ levels: lv, currentIdx: 0, currentRemainingSec: 0, totalChips: 22400, nowMs: 0, targetMs: (15 + 40) * 60000 })
    if ('error' in r) throw new Error(r.error)
    expect(r.levels[2].duration).toBe(15)
    expect(r.endIdx).toBe(5)
    const r2 = fitToEndTime({ levels: lv, currentIdx: 0, currentRemainingSec: 0, totalChips: 22400, nowMs: 0, targetMs: (15 + 40) * 60000, breakOverrides: { 2: 5 } })
    if ('error' in r2) throw new Error(r2.error)
    expect(r2.levels[2].duration).toBe(5)
    expect(r2.endAtMs).toBeLessThanOrEqual((15 + 40) * 60000)
  })
  it('表が足りなければレベルを足す', () => {
    const r = fitToEndTime({ levels: [L(100), L(200)], currentIdx: 0, currentRemainingSec: 0, totalChips: 1_000_000, nowMs: 0, targetMs: 600 * 60000 })
    if ('error' in r) throw new Error(r.error)
    expect(r.levels.length).toBeGreaterThan(2)
    expect(1_000_000 / 2 / (r.levels[r.endIdx].bigBlind as number)).toBeLessThanOrEqual(7)
  })
  it('間に合わないときは全部 3 分', () => {
    const r = fitToEndTime({ levels, currentIdx: 1, currentRemainingSec: 0, totalChips: 140000, nowMs: 0, targetMs: 10 * 60000 })
    if ('error' in r) throw new Error(r.error)
    expect(r.impossible).toBe(true)
    expect(r.levels.slice(2, 13).every(l => l.duration === 3)).toBe(true)
  })
  it('すでに終了レベル', () => {
    const r = fitToEndTime({ levels, currentIdx: 12, currentRemainingSec: 0, totalChips: 140000, nowMs: 0, targetMs: 60 * 60000 })
    expect('error' in r && r.error).toBe('already')
  })
  it('時刻', () => {
    const now = new Date(2026, 0, 1, 20, 0).getTime()
    expect(new Date(clockToMs('22:30', now)!).getHours()).toBe(22)
    expect(clockToMs('19:00', now)! - now).toBe(23 * 3600000)
  })
})

import { describe, expect, it } from 'vitest'
import { CURVE, CURVE_BARS, litBars } from '../lib/ratingCurve'

describe('偏差値の山', () => {
  it('50 が頂上で左右対称', () => {
    expect(CURVE).toHaveLength(CURVE_BARS)
    CURVE.forEach((h, i) => expect(h).toBeCloseTo(CURVE[CURVE_BARS - 1 - i]))
    expect(Math.max(...CURVE)).toBe(CURVE[CURVE_BARS / 2])
  })
  it('50 はちょうど半分。範囲の外と数字でない値でも壊れない', () => {
    expect(litBars(50)).toBe(CURVE_BARS / 2)
    expect(litBars(60)).toBeGreaterThan(litBars(55))
    expect([litBars(5), litBars(120), litBars(NaN)]).toEqual([0, CURVE_BARS, CURVE_BARS])
  })
})

/**
 * 模様の役割がずれないかの検査(オーナー指示・2026-12-28。決まりは CLAUDE.md「配色と質感」)。
 * 1 つの役割に 1 つの模様。偏差値のカードが画面ごとに違う柄になっていた。
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const files: { path: string; src: string }[] = []
const walk = (d: string) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.tsx$/.test(n)) files.push({ path: p, src: readFileSync(p, 'utf8') })
  }
}
['app', 'components'].forEach(walk)
const using = (cls: string) => files.filter(f => new RegExp(`className=[^>]*[\\s"'\`]${cls}[\\s"'\`]`).test(f.src)).map(f => f.path)

describe('模様の役割', () => {
  it('偏差値の模様は RatingFace だけが使う', () => {
    expect(using('face-rating')).toEqual(['components/RatingFace.tsx'])
  })
  it('地の模様は TechBackdrop だけが使う', () => {
    expect(using('app-bg')).toEqual(['components/TechBackdrop.tsx'])
  })
  it('方眼はタイマー画面の中だけ', () => {
    expect(using('tech-grid').filter(p => !p.includes('store/timer/'))).toEqual([])
  })
})

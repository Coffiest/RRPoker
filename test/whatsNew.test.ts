import { describe, it, expect } from 'vitest'
import { unseenReleases, RELEASES, type Release } from '@/lib/whatsNew'

const R: Release[] = [
  { id: 'b', date: '2026-12-23', audience: 'store', title: 's', items: [] },
  { id: 'a', date: '2026-12-01', audience: 'all', title: 'a', items: [] },
  { id: 'p', date: '2026-12-01', audience: 'player', title: 'p', items: [] },
]

describe('whatsNew', () => {
  it('店舗の機能は店舗だけ', () => {
    expect(unseenReleases({ role: 'player', seen: [], releases: R }).map(r => r.id)).toEqual(['a', 'p'])
    expect(unseenReleases({ role: 'store', seen: [], releases: R }).map(r => r.id)).toEqual(['b', 'a'])
  })
  it('見たものは出さない', () => {
    expect(unseenReleases({ role: 'store', seen: ['b', 'a'], releases: R })).toEqual([])
  })
  it('アカウントを作る前のお知らせは出さない', () => {
    const created = new Date('2026-12-10T12:00:00').getTime()
    expect(unseenReleases({ role: 'store', seen: [], createdAtMs: created, releases: R }).map(r => r.id)).toEqual(['b'])
  })
  it('ID が重ならない', () => {
    expect(new Set(RELEASES.map(r => r.id)).size).toBe(RELEASES.length)
    for (const r of RELEASES) expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

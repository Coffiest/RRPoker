'use client'

/**
 * 「所属」の入力(オーナー指定・2026-11-03)。
 * 所属しているサークル、よく行く店舗、所属している店舗など。
 *
 * - 入店したことのある店舗を一番上に、その下に近い店舗を候補として出す。選ぶと店舗のアイコン付きになる。
 * - 自由入力もできる(この場合アイコンは出さない)。
 * 値は { affiliation, affiliationStoreId, affiliationIconUrl } の 3 つで users/{uid} に保存する(呼び出し側)。
 */

import { useEffect, useMemo, useState } from 'react'
import { collection, getDocs } from 'firebase/firestore'
import { Check, Store } from 'lucide-react'
import { db } from '@/lib/firebase'
import { readCachedGeoConsent } from '@/lib/geoConsent'

export type Affiliation = { affiliation: string; affiliationStoreId: string | null; affiliationIconUrl: string | null }

type StoreRow = { id: string; name: string; iconUrl: string | null; lat?: number; lng?: number }

function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = (v: number) => (v * Math.PI) / 180
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export default function AffiliationPicker({ value, onChange, joinedStoreIds }: {
  value: Affiliation
  onChange: (v: Affiliation) => void
  /** 入店したことのある店舗(users.joinedStores) */
  joinedStoreIds: string[]
}) {
  const [stores, setStores] = useState<StoreRow[]>([])
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null)
  const [text, setText] = useState(value.affiliationStoreId ? '' : value.affiliation)

  useEffect(() => {
    getDocs(collection(db, 'stores')).then(snap => {
      const list: StoreRow[] = []
      snap.forEach(d => {
        const x = d.data()
        list.push({ id: d.id, name: x.name ?? '店舗', iconUrl: x.iconUrl ?? null, lat: typeof x.lat === 'number' ? x.lat : undefined, lng: typeof x.lng === 'number' ? x.lng : undefined })
      })
      setStores(list)
    }).catch(() => {})
    // 位置情報は、利用に同意済みのときだけ使う(同意の確認は lib/geoConsent.ts)
    if (readCachedGeoConsent() === 'granted' && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(p => setHere({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { timeout: 5000 })
    }
  }, [])

  const joined = useMemo(() => stores.filter(s => joinedStoreIds.includes(s.id)), [stores, joinedStoreIds])
  const nearby = useMemo(() => {
    const rest = stores.filter(s => !joinedStoreIds.includes(s.id))
    if (!here) return rest.slice(0, 8)
    return rest
      .filter(s => s.lat !== undefined && s.lng !== undefined)
      .sort((a, b) => km(here.lat, here.lng, a.lat!, a.lng!) - km(here.lat, here.lng, b.lat!, b.lng!))
      .slice(0, 8)
  }, [stores, joinedStoreIds, here])

  const pick = (s: StoreRow) => { setText(''); onChange({ affiliation: s.name, affiliationStoreId: s.id, affiliationIconUrl: s.iconUrl }) }

  const row = (s: StoreRow) => {
    const on = value.affiliationStoreId === s.id
    return (
      <button key={s.id} type="button" className="f-row has-ico" onClick={() => pick(s)} aria-pressed={on}>
        <span style={{ width: 32, height: 32, borderRadius: '50%', overflow: 'hidden', background: 'var(--well)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {s.iconUrl
            // eslint-disable-next-line @next/next/no-img-element -- 店舗のアイコン(data URL)
            ? <img src={s.iconUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <Store size={16} strokeWidth={2} color="var(--label3)" aria-hidden />}
        </span>
        <span className="f-l" style={{ fontWeight: on ? 700 : 400 }}>{s.name}</span>
        {on && <Check size={18} strokeWidth={2} color="var(--accent-ink)" aria-hidden />}
      </button>
    )
  }

  return (
    <div>
      <div className="f-group">
        <div className="f-row">
          <input aria-label="所属" type="text" value={text} maxLength={40} placeholder="自由に入力(例: 〇〇大学ポーカーサークル)" className="f-l" style={{ textAlign: 'left' }}
            onChange={e => { setText(e.target.value); onChange({ affiliation: e.target.value, affiliationStoreId: null, affiliationIconUrl: null }) }} />
        </div>
        {value.affiliationStoreId && (
          <div className="f-row">
            <span className="f-l"><small>選択中</small>{value.affiliation}</span>
            <button type="button" className="a-txt" style={{ color: '#C62828' }} onClick={() => onChange({ affiliation: '', affiliationStoreId: null, affiliationIconUrl: null })}>外す</button>
          </div>
        )}
      </div>
      <p className="f-note">所属しているサークル、もしくはよく行く店舗、所属している店舗など</p>
      {joined.length > 0 && <><p className="f-h">入店したことのある店舗</p><div className="f-group">{joined.map(row)}</div></>}
      {nearby.length > 0 && <><p className="f-h">{here ? '近くの店舗' : 'ほかの店舗'}</p><div className="f-group">{nearby.map(row)}</div></>}
    </div>
  )
}

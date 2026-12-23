'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import PcSidebar from '@/components/PcSidebar'
import WhatsNew from '@/components/WhatsNew'
import { auth, db } from '@/lib/firebase'
import { doc, getDoc } from 'firebase/firestore'

export default function HomeLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname() ?? ''
  const [ready, setReady] = useState(false)
  // 新機能のお知らせ(lib/whatsNew.ts)に使う、アカウントの情報
  const [me, setMe] = useState<{ uid: string; role: string | null; seen: string[]; createdAtMs: number | null } | null>(null)

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!user) {
        router.replace('/login')
        return
      }
      const snap = await getDoc(doc(db, 'users', user.uid))
      const data = snap.data()
      if (data?.role === 'player' && !data?.profileCompleted) {
        router.replace('/onboarding/user/profile')
        return
      }
      // 名前は必須(2026-11-09)。名前の無いプレイヤーは、名前を入れるまでホームに入れない
      if (data?.role === 'player' && !String(data?.name ?? '').trim()) {
        router.replace('/onboarding/user/name')
        return
      }
      setMe({
        uid: user.uid,
        role: typeof data?.role === 'string' ? data.role : null,
        seen: Array.isArray(data?.whatsNewSeen) ? data.whatsNewSeen : [],
        createdAtMs: data?.createdAt?.toMillis?.() ?? null,
      })
      setReady(true)
    })
    return () => unsub()
  }, [router])

  if (!ready) return null
  // 地を敷く。真っ白のままではガラスの面が透ける先を持てず、素材に見えない。
  // タイマー画面は自前で全面に背景を敷いているので、ここの影響を受けない。
  // PC では左にサイドバーを出す(表示は html.pc のときだけ。globals.css)。
  // タイマー画面は全画面で使うので出さない。店舗の画面かどうかはパスで決める。
  const isTimer = pathname.startsWith('/home/store/timer')
  if (isTimer) return <div className="a-app-bg">{children}</div>
  // TVと連携(/home/pair)は店舗だけの画面なので、店舗のメニューを出す。
  const variant = pathname.startsWith('/home/store') || pathname.startsWith('/home/pair') ? 'store' : 'player'
  return (
    <div className="a-app-bg pc-shell">
      <PcSidebar variant={variant} />
      {children}
      {me && <WhatsNew uid={me.uid} role={me.role} seen={me.seen} createdAtMs={me.createdAtMs} />}
    </div>
  )
}

'use client'

import { useState, useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { FiHome, FiUser, FiPlus } from 'react-icons/fi'
import { hapticTap } from '@/lib/haptics'

type ActiveTab = 'home' | 'action' | 'mypage'

const INDEX: Record<ActiveTab, number> = { home: 0, action: 1, mypage: 2 }

function getActiveTab(pathname: string): ActiveTab {
  if (pathname.startsWith('/home/store/mypage') || pathname.startsWith('/home/store/settings')) return 'mypage'
  if (pathname.startsWith('/home/store/tournaments')) return 'action'
  return 'home'
}

export default function StoreBottomNav() {
  const router   = useRouter()
  const pathname = usePathname()
  const activeTab = getActiveTab(pathname)

  // 画面ごとに作り直されるので、前にいたタブから滑らせる
  const [shown, setShown] = useState<ActiveTab>(activeTab)
  const [transition, setTransition] = useState(false)

  useEffect(() => {
    const stored = sessionStorage.getItem('rrpoker.nav.store') as ActiveTab | null
    const prev = stored ?? activeTab

    setTransition(false)
    setShown(prev)

    requestAnimationFrame(() => requestAnimationFrame(() => {
      setTransition(true)
      setShown(activeTab)
    }))

    sessionStorage.setItem('rrpoker.nav.store', activeTab)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const col = (tab: ActiveTab) => ({
    color: 'var(--label)',
    fontWeight: activeTab === tab ? 700 : 400,
  })

  return (
    <nav className="pc-hide fixed left-0 right-0 z-[80] gutter" style={{ bottom: 'max(20px, env(safe-area-inset-bottom, 0px))' }}>
      <div
        className="lg-dock mx-auto max-w-[400px] grid grid-cols-3 items-center"
        style={{ ['--i' as string]: INDEX[shown], padding: '8px 0' }}
      >
        {/* 選択中の列の下を滑る板。真ん中のときは + の丸の輪で示すので消す */}
        <span aria-hidden="true" className={`lg-glider${transition ? '' : ' is-first'}`} style={{ opacity: shown === 'action' ? 0 : 1 }} />

        {/* Home */}
        <button
          type="button"
          onClick={() => { hapticTap(); router.push('/home/store') }}
          className="flex flex-col items-center gap-1"
          style={{ ...col('home'), background: 'none', border: 'none', cursor: 'pointer', minHeight: 48, justifyContent: 'center' }}
        >
          <FiHome size={22} />
          <span style={{ fontSize: 10, fontWeight: col('home').fontWeight, letterSpacing: '0.06em' }}>HOME</span>
        </button>

        {/* Center */}
        <div className="flex justify-center">
          <button
            type="button"
            aria-label="トーナメント" onClick={() => { hapticTap(); router.push('/home/store/tournaments') }}
            className="flex items-center justify-center active:scale-95 transition-all"
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              background: 'var(--fill-key)',
              border: 'none',
              cursor: 'pointer',
              boxShadow: activeTab === 'action' ? 'var(--lg-key-rim), 0 0 0 3px rgba(242, 169, 0,0.35)' : 'var(--lg-key-rim)',
              transition: 'box-shadow 0.35s ease',
            }}
          >
            <FiPlus size={24} style={{ color: '#fff' }} />
          </button>
        </div>

        {/* Mypage */}
        <button
          type="button"
          onClick={() => { hapticTap(); router.push('/home/store/mypage') }}
          className="flex flex-col items-center gap-1"
          style={{ ...col('mypage'), background: 'none', border: 'none', cursor: 'pointer', minHeight: 48, justifyContent: 'center' }}
        >
          <FiUser size={22} />
          <span style={{ fontSize: 10, fontWeight: col('mypage').fontWeight, letterSpacing: '0.06em' }}>MY PAGE</span>
        </button>
      </div>
    </nav>
  )
}

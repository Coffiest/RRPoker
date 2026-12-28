'use client'

import { useState, useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { FiHome, FiUser, FiPlus } from 'react-icons/fi'
import { hapticTap } from '@/lib/haptics'

type ActiveTab = 'home' | 'action' | 'mypage'

const IND_LEFT: Record<ActiveTab, string> = {
  home:   'calc(100% / 6 - 24px)',
  action: 'calc(50% - 24px)',
  mypage: 'calc(5 * 100% / 6 - 24px)',
}

const GLASS: React.CSSProperties = {
  borderRadius: 9999,
  background: 'rgba(255,253,244,0.86)',
  backdropFilter: 'blur(20px) saturate(1.4)',
  WebkitBackdropFilter: 'blur(20px) saturate(1.4)',
  border: 'none',
  boxShadow: '0 0 0 1px rgba(58,50,16,0.14), 0 8px 24px -8px rgba(58,50,16,0.34)',
}

function getActiveTab(pathname: string): ActiveTab {
  if (pathname.startsWith('/home/store/mypage') || pathname.startsWith('/home/store/settings')) return 'mypage'
  if (pathname.startsWith('/home/store/tournaments')) return 'action'
  return 'home'
}

export default function StoreBottomNav() {
  const router   = useRouter()
  const pathname = usePathname()
  const activeTab = getActiveTab(pathname)

  const [indLeft,    setIndLeft]    = useState(IND_LEFT[activeTab])
  const [indVisible, setIndVisible] = useState(activeTab !== 'action')
  const [transition, setTransition] = useState(false)

  useEffect(() => {
    const stored = sessionStorage.getItem('rrpoker.nav.store') as ActiveTab | null
    const prev = stored ?? activeTab

    setTransition(false)
    setIndLeft(IND_LEFT[prev])
    setIndVisible(prev !== 'action')

    requestAnimationFrame(() => requestAnimationFrame(() => {
      setTransition(true)
      setIndLeft(IND_LEFT[activeTab])
      setIndVisible(activeTab !== 'action')
    }))

    sessionStorage.setItem('rrpoker.nav.store', activeTab)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const col = (tab: ActiveTab) => ({
    color: activeTab === tab ? 'var(--label)' : 'var(--label2)',
    fontWeight: activeTab === tab ? 700 : 400,
  })

  return (
    <nav className="pc-hide fixed left-0 right-0 z-[80] gutter" style={{ bottom: 'max(20px, env(safe-area-inset-bottom, 0px))' }}>
      <div
        className="mx-auto max-w-[400px] relative grid grid-cols-3 items-center"
        style={{ ...GLASS, padding: '12px 0' }}
      >
        {/* Sliding indicator */}
        <div style={{
          position: 'absolute',
          left: indLeft,
          top: '50%',
          transform: 'translateY(-50%)',
          width: 48,
          height: 48,
          borderRadius: '50%',
          background: 'rgba(242, 169, 0,0.34)',
          opacity: indVisible ? 1 : 0,
          transition: transition
            ? 'left 0.4s cubic-bezier(0.32,0.72,0,1), opacity 0.25s ease'
            : 'opacity 0.25s ease',
          pointerEvents: 'none',
        }} />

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
              boxShadow: activeTab === 'action' ? '0 0 0 3px rgba(242, 169, 0,0.35)' : 'none',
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

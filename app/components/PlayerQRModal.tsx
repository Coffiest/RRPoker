'use client'

import { QRCodeSVG } from 'qrcode.react'
import AppleSheet from '@/components/AppleSheet'
import PlayerAvatar from '@/components/PlayerAvatar'

interface Props {
  uid: string
  name: string
  iconUrl?: string
  onClose: () => void
}

export default function PlayerQRModal({ uid, name, iconUrl, onClose }: Props) {
  const value = `rrpoker:checkin:${uid}`

  return (
    <AppleSheet open onClose={onClose} zIndex={300} title="入店QRコード">
      <style>{`
        @keyframes qr-scan-line { from { transform: translateY(0) } to { transform: translateY(236px) } }
        .qr-scan-line { position: absolute; left: 4px; right: 4px; top: 8px; height: 2px; border-radius: 2px;
          background: linear-gradient(90deg, transparent, #F2A900, transparent); animation: qr-scan-line 1.4s ease-in-out 4 alternate }
        @media (prefers-reduced-motion: reduce) { .qr-scan-line { display: none } }
      `}</style>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '8px 0 8px' }}>
        <div style={{ position: 'relative', padding: 16, background: '#fff', borderRadius: 24, boxShadow: 'var(--card-shadow)' }}>
          <QRCodeSVG value={value} size={220} level="H" bgColor="#ffffff" fgColor="#000000" style={{ display: 'block' }} />
          <div className="qr-scan-line" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 24, maxWidth: '100%' }}>
          <PlayerAvatar src={iconUrl} size={36} alt={name} />
          <p style={{ minWidth: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.3, color: 'var(--label)' }}>{name || 'プレイヤー'}</p>
        </div>
        <p className="term-comment" style={{ fontSize: 13, color: 'var(--label3)', marginTop: 8 }}>このQRを店舗スタッフに見せてください</p>
      </div>
    </AppleSheet>
  )
}

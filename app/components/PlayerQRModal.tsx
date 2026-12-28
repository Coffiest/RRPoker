'use client'

import { User } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { FiX } from 'react-icons/fi'

interface Props {
  uid: string
  name: string
  iconUrl?: string
  onClose: () => void
}

export default function PlayerQRModal({ uid, name, iconUrl, onClose }: Props) {
  const value = `rrpoker:checkin:${uid}`

  return (
    <div
      className="fixed inset-0 z-[300] flex flex-col justify-end"
      style={{ background: 'rgba(0,0,0,0.28)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)' }}
      onClick={onClose}
    >
      <style>{`
        @keyframes qr-sheet-up {
          from { transform: translateY(100%); opacity: 0; }
          to   { transform: translateY(0); opacity: 1; }
        }
        @keyframes qr-scan-line {
          0%   { top: 8px; opacity: 1; }
          90%  { top: calc(100% - 8px); opacity: 1; }
          100% { top: 8px; opacity: 0; }
        }
        .qr-sheet { animation: qr-sheet-up .38s cubic-bezier(.22,1,.36,1) both; }
        .qr-scan-line {
          position: absolute; left: 4px; right: 4px; height: 2px;
          background: linear-gradient(90deg, transparent, #F0C701, transparent);
          animation: qr-scan-line 2.2s ease-in-out 3;
          border-radius: 2px;
        }
      `}</style>

      {/* Sheet — stop click propagation so tapping inside doesn't close */}
      <div
        className="qr-sheet"
        style={{ background: 'rgba(255,255,255,0.94)', backdropFilter: 'blur(40px) saturate(200%)', WebkitBackdropFilter: 'blur(40px) saturate(200%)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9), 0 4px 12px rgba(0,0,0,0.06), 0 28px 68px rgba(0,0,0,0.16)', borderRadius: '34px 34px 0 0', padding: '16px 24px 48px' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="a-grabber" style={{ marginTop: 0, marginBottom: 16 }} />
        {/* Handle bar */}
        <div style={{ width: 36, height: 4, borderRadius: 2, background: 'rgba(58,50,16,0.18)', margin: '0 auto 24px' }} />

        {/* Title row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(240,199,1,0.1)', border: '1px solid rgba(240,199,1,0.25)', borderRadius: 99, padding: '4px 16px' }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#F0C701', display: 'inline-block' }} />
            <span className="tech-label tech-label-bracket" style={{ fontSize: 11, color: 'var(--accent-ink)' }}>入店QRコード</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(120,106,48,0.12)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <FiX size={16} style={{ color: '#1C1C1E' }} />
          </button>
        </div>

        {/* QR */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
          <div style={{ position: 'relative', padding: 16, background: '#fff', borderRadius: 18, border: '1px solid rgba(0,0,0,0.07)', boxShadow: '0 4px 24px rgba(0,0,0,0.08)' }}>
            <QRCodeSVG
              value={value}
              size={220}
              level="H"
              bgColor="#ffffff"
              fgColor="#000000"
              style={{ display: 'block' }}
            />
            <div className="qr-scan-line" />
          </div>
        </div>

        {/* Player info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, background: '#F6F1DE', borderRadius: 16, padding: '16px 16px' }}>
          <div style={{ width: 44, height: 44, borderRadius: '50%', border: '2px solid #F0C701', overflow: 'hidden', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            {iconUrl
              ? <img src={iconUrl} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : <User size={18} strokeWidth={2} color="#6E6E73" aria-hidden />
            }
          </div>
          <div>
            <p style={{ fontSize: 15, fontWeight: 700, color: '#1C1C1E', letterSpacing: '-0.2px' }}>{name || 'プレイヤー'}</p>
            <p className="term-comment" style={{ fontSize: 11, color: 'var(--label3)', marginTop: 4 }}>このQRを店舗スタッフに見せてください</p>
          </div>
        </div>
      </div>
    </div>
  )
}

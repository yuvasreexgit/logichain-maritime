import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Download, ExternalLink } from 'lucide-react'
import '../features.css'

export function trackingUrl(eblNumber) {
  return `${window.location.origin}/track/${encodeURIComponent(eblNumber)}`
}

/** QR code encoding the public tracking URL of an eBL. */
export default function QrCode({ eblNumber, size = 132, caption = 'Scan to track & verify', showActions = true, showLink = true }) {
  const [src, setSrc] = useState(null)
  const url = trackingUrl(eblNumber)

  useEffect(() => {
    let alive = true
    QRCode.toDataURL(url, { width: 512, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0B1F24', light: '#FFFFFF' } })
      .then((d) => { if (alive) setSrc(d) })
      .catch(() => { if (alive) setSrc(null) })
    return () => { alive = false }
  }, [url])

  return (
    <div className="qr-block">
      <div className="qr-img" style={{ width: size, height: size }}>
        {src ? <img src={src} alt={`QR code for ${eblNumber}`} width={size} height={size} /> : <span className="spinner" />}
      </div>
      <div className="qr-side">
        {caption && <div className="qr-caption">{caption}</div>}
        {showActions && (
          <div className="qr-actions">
            <a className={`btn btn-sm${src ? '' : ' disabled'}`} href={src || undefined} download={`${eblNumber}-qr.png`}>
              <Download size={14} /> Download QR
            </a>
            {showLink && (
              <a className="btn btn-sm" href={`/track/${encodeURIComponent(eblNumber)}`} target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Open public tracking page
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

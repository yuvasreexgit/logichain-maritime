import { useEffect, useRef } from 'react'

/**
 * Rubber stamp that thumps onto the eBL card after "Verify on blockchain":
 * green "VERIFIED ON-CHAIN" with the latest anchored block, or red "TAMPERED".
 * Ink texture = SVG turbulence speckle + a little edge displacement (rendered once, static).
 */
export default function VerifyStamp({ valid, block, mismatches = 0 }) {
  const ref = useRef(null)
  const id = valid ? 'stamp-ink-ok' : 'stamp-ink-bad'
  const day = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()

  // the card takes the impact: a tiny press-and-recover as the stamp lands
  useEffect(() => {
    const card = ref.current?.closest('.ebl')
    if (!card?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    card.animate(
      [{ transform: 'none' }, { transform: 'translateY(2px) scale(.997)' }, { transform: 'none' }],
      { duration: 280, delay: 270, easing: 'cubic-bezier(.3,.7,.4,1)' },
    )
  }, [])

  return (
    <div ref={ref} className={`stamp ${valid ? 'stamp-ok' : 'stamp-bad'}`} role="img"
      aria-label={valid ? `Verified on-chain${block != null ? `, block ${block}` : ''}` : 'Tampered: records do not match the chain'}>
      <svg viewBox="0 0 230 116" aria-hidden="true">
        <defs>
          <filter id={id} x="-4%" y="-6%" width="108%" height="112%">
            <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed={valid ? 7 : 11} result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.6 0 0 0 2.2" result="speckle" />
            <feComposite in="SourceGraphic" in2="speckle" operator="in" result="ink" />
            <feDisplacementMap in="ink" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
        <g filter={`url(#${id})`} fill="none" stroke="currentColor">
          <rect x="4" y="4" width="222" height="108" rx="10" strokeWidth="3.4" />
          <rect x="11" y="11" width="208" height="94" rx="6" strokeWidth="1.2" />
          <g fill="currentColor" stroke="none" textAnchor="middle">
            <text x="115" y="28" className="st-small">LOGICHAIN · CUSTODY LEDGER</text>
            {valid ? (
              <>
                <text x="115" y="60" className="st-big">VERIFIED</text>
                <text x="115" y="80" className="st-mid">ON-CHAIN</text>
                <text x="115" y="98" className="st-small">{block != null ? `BLOCK #${block}` : 'ANCHORED'} · {day}</text>
              </>
            ) : (
              <>
                <text x="115" y="64" className="st-big">TAMPERED</text>
                <text x="115" y="81" className="st-mid">RECORD ≠ CHAIN</text>
                <text x="115" y="98" className="st-small">{mismatches ? `${mismatches} MISMATCH${mismatches > 1 ? 'ES' : ''}` : 'HASH MISMATCH'} · {day}</text>
              </>
            )}
          </g>
          <path d="M22 36 H208 M22 86.5 H208" strokeWidth=".9" opacity=".7" />
        </g>
      </svg>
    </div>
  )
}

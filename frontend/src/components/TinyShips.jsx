/**
 * Tiny flat ship silhouettes (side view, bow to the right) shared by the voyage-scroll ship, the
 * "sea of ships" background and the custody chain — plus the motion hooks they all respect.
 * Paint comes from CSS variables (see delight.css "tiny ships"), so the art follows light / dark /
 * gingham and the accent colour.
 */
import { useEffect, useState } from 'react'
import { useTheme } from '../ThemeContext'

/** Live `prefers-reduced-motion: reduce`. */
export function useReducedMotion() {
  const q = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => window.matchMedia?.(q).matches ?? false)
  useEffect(() => {
    const mq = window.matchMedia?.(q)
    if (!mq) return undefined
    const on = (e) => setReduced(e.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return reduced
}

/** { on: user wants ship animations, still: draw everything without motion } */
export function useShipMotion() {
  const { ships } = useTheme()
  const reduced = useReducedMotion()
  return { on: ships, still: !ships || reduced, reduced }
}

// All drawn on a 40 × 16 box, waterline ≈ y 12.
const ART = {
  container: (
    <>
      <rect className="tsh-c1" x="10.4" y="6.6" width="6.4" height="3.6" rx=".4" />
      <rect className="tsh-c2" x="17.3" y="5" width="6.4" height="5.2" rx=".4" />
      <rect className="tsh-c3" x="24.2" y="6.6" width="6.4" height="3.6" rx=".4" />
      <rect className="tsh-house" x="3.4" y="3.4" width="5.2" height="6.8" rx=".5" />
      <rect className="tsh-win" x="4.2" y="4.3" width="3.6" height="1" rx=".3" />
      <path className="tsh-hull" d="M1 10.2 H33 Q37 10 39.5 8 L36.6 14.6 H4.6 Q2 13 1 10.2 Z" />
    </>
  ),
  tanker: (
    <>
      <rect className="tsh-house" x="3" y="4.6" width="6" height="5.8" rx=".5" />
      <rect className="tsh-c2" x="4" y="2.6" width="2.4" height="2" rx=".3" />
      <rect className="tsh-win" x="3.8" y="5.4" width="4.4" height=".9" rx=".3" />
      <rect className="tsh-c4" x="11" y="9.2" width="23" height="1.1" rx=".4" />
      <path className="tsh-hull" d="M1 10.4 H35 Q38 10.2 39.5 9 L37 14.6 H4 Q2 13 1 10.4 Z" />
    </>
  ),
  tug: (
    <>
      <rect className="tsh-c4" x="9.4" y="5.4" width="2.6" height="5.2" rx=".4" />
      <rect className="tsh-house" x="13" y="5.2" width="10" height="5.4" rx=".5" />
      <rect className="tsh-house" x="15" y="2.6" width="6" height="2.8" rx=".5" />
      <rect className="tsh-win" x="15.7" y="3.3" width="4.6" height="1" rx=".3" />
      <path className="tsh-hull" d="M4 10.6 H28 Q33 10.4 36.5 8 L33.2 14.6 H7.4 Q5 13 4 10.6 Z" />
      <path className="tsh-c1-s" d="M6.2 12.2 H33.6" strokeWidth="1.2" />
    </>
  ),
  sail: (
    <>
      <path className="tsh-mast" d="M20 1 V11" strokeWidth=".7" />
      <path className="tsh-sail" d="M19.4 1.6 V10.6 H11.2 Z" />
      <path className="tsh-sail" d="M20.6 3 V10.6 H28 Z" />
      <path className="tsh-hull" d="M6 11 H32 Q35.5 10.9 37.5 9.4 L33.4 14.2 H9.2 Q7 13 6 11 Z" />
    </>
  ),
  ferry: (
    <>
      <rect className="tsh-c1" x="19" y=".8" width="3" height="2.4" rx=".4" />
      <rect className="tsh-sail" x="8.6" y="3" width="19" height="3.2" rx=".6" />
      <rect className="tsh-sail" x="5" y="5.8" width="27.5" height="4.6" rx=".6" />
      <path className="tsh-win-row" d="M7 8 H30.5" strokeWidth="1" strokeDasharray="1.6 1" />
      <path className="tsh-hull" d="M1 10.2 H35 Q38 10 39.5 8 L37 14.6 H3.6 Q1.8 13 1 10.2 Z" />
      <path className="tsh-c2-s" d="M3 12.3 H37.6" strokeWidth=".9" />
    </>
  ),
}

/** One tiny vessel. `type`: container | tanker | tug | sail | ferry. */
export function TinyShip({ type = 'container', width = 28, className = '', children }) {
  return (
    <svg viewBox="0 0 40 16" width={width} height={(width * 16) / 40} className={`tsh ${className}`} aria-hidden="true" overflow="visible">
      {ART[type] || ART.container}
      {children}
    </svg>
  )
}

import { useEffect, useRef } from 'react'
import { useTheme } from '../ThemeContext'
import { TinyShip, useReducedMotion } from './TinyShips'

/**
 * "The page is the sea": a fixed background layer inside the app shell (behind the cards, above the
 * page background) with very faint wave lines and a dozen tiny vessels crossing slowly in lanes.
 * Cards are opaque, so ships show in the gaps between them.
 *
 * Motion is pure CSS transforms (one keyframe, per-ship duration / delay / direction). Each mover is
 * as wide as the layer, so translateX(100%) = one full crossing; ships start and end off-edge.
 * Negative delays mean the sea is already busy on load (nobody pops in). The layer pauses while the
 * tab is hidden; hovering a card slows the ships whose lane passes behind it (Web Animations
 * playbackRate, no restart). Reduced motion: ships are drawn at fixed points, no waves move.
 * Gingham: the check stays; no wave lines, fewer ships, drawn stronger so they read on the checks.
 */
// top: % of layer height · dur: seconds per crossing · w: px · dir: 1 → right, -1 → left
const FLEET = [
  { type: 'container', top: 13, dur: 52, w: 28, dir: 1, at: 0.15, g: 1 },
  { type: 'sail', top: 21, dur: 44, w: 16, dir: -1, at: 0.62 },
  { type: 'tanker', top: 29, dur: 58, w: 30, dir: -1, at: 0.3, g: 1 },
  { type: 'tug', top: 36, dur: 26, w: 14, dir: 1, at: 0.8, g: 1 },
  { type: 'ferry', top: 44, dur: 38, w: 24, dir: 1, at: 0.42 },
  { type: 'container', top: 52, dur: 56, w: 24, dir: -1, at: 0.7, g: 1 },
  { type: 'sail', top: 59, dur: 34, w: 13, dir: 1, at: 0.05 },
  { type: 'tanker', top: 66, dur: 60, w: 26, dir: 1, at: 0.55, g: 1 },
  { type: 'ferry', top: 73, dur: 40, w: 22, dir: -1, at: 0.22, g: 1 },
  { type: 'tug', top: 80, dur: 24, w: 12, dir: -1, at: 0.9 },
  { type: 'container', top: 87, dur: 48, w: 26, dir: 1, at: 0.36, g: 1 },
  { type: 'sail', top: 94, dur: 36, w: 15, dir: -1, at: 0.48, g: 1 },
]

export default function SeaOfShips() {
  const { mode } = useTheme()
  const reduced = useReducedMotion()
  const gingham = mode === 'gingham'
  const ref = useRef(null)
  const fleet = gingham ? FLEET.filter((s) => s.g) : FLEET

  // pause while the tab is hidden
  useEffect(() => {
    const el = ref.current
    const on = () => el?.classList.toggle('paused', document.hidden)
    on()
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])

  // hovering a card: ships whose lane runs behind it ease off
  useEffect(() => {
    if (reduced) return undefined
    const layer = ref.current
    let current = null
    const rate = (card) => {
      const r = card?.getBoundingClientRect()
      const lr = layer.getBoundingClientRect()
      layer.querySelectorAll('.sea-mover').forEach((m) => {
        const y = lr.top + (parseFloat(m.dataset.top) / 100) * lr.height
        const slow = r && y > r.top - 16 && y < r.bottom + 16
        m.getAnimations?.().forEach((a) => {
          if (a.updatePlaybackRate) a.updatePlaybackRate(slow ? 0.3 : 1); else a.playbackRate = slow ? 0.3 : 1
        })
      })
    }
    const over = (e) => {
      const card = e.target.closest?.('.content .card')
      if (card === current) return
      current = card
      rate(card)
    }
    document.addEventListener('pointerover', over, { passive: true })
    return () => { document.removeEventListener('pointerover', over); if (current) rate(null) }
  }, [reduced, gingham])

  return (
    <div ref={ref} className={`sea-layer${reduced ? ' still' : ''}`} aria-hidden="true">
      {!gingham && (
        <svg className="sea-waves" width="100%" height="100%">
          <defs>
            <pattern id="sea-wave-pat" width="120" height="64" patternUnits="userSpaceOnUse">
              <path d="M0 20 Q15 16 30 20 T60 20 T90 20 T120 20" />
              <path d="M0 52 Q15 56 30 52 T60 52 T90 52 T120 52" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#sea-wave-pat)" />
        </svg>
      )}
      {fleet.map((s, i) => (
        <div key={`${gingham}-${i}`} className={`sea-mover${s.dir < 0 ? ' west' : ''}`} data-top={s.top}
          style={{ top: `${s.top}%`, animationDuration: `${s.dur}s`, animationDelay: `${(-s.at * s.dur).toFixed(1)}s`, '--at': s.at }}>
          <div className="sea-ship" style={{ animationDelay: `${(-i * 0.7).toFixed(1)}s` }}>
            <TinyShip type={s.type} width={s.w} />
          </div>
        </div>
      ))}
    </div>
  )
}

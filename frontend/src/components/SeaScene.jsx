/**
 * The living sea behind the login page — golden hour in the light theme, a calm night in the dark one.
 *
 *  - Three shipping lanes at different distances (far / mid / near) with parallax speeds, ships
 *    crossing in both directions and never popping in or out (each enters and leaves off-screen).
 *  - Each vessel trails a Kelvin-style V wake that widens with distance, a turbulent prop-wash
 *    streak, a bow wave, a faint funnel smoke wisp, and shimmering light reflections on the water.
 *    Nav lights follow COLREGS as seen from abeam: white mastheads + the ONE sidelight facing us
 *    (green = heading right / starboard side, red = heading left / port side).
 *  - A tug escorts the near ship; a trawler lies to her nets with green-over-white lights and a lantern.
 *  - Rare moments on randomised timers: a humpback blows, rolls and lifts its flukes; dolphins
 *    arc; a shooting star; a loose skein of gulls.
 *  - Very subtle pointer parallax on the wave bands.
 *
 * All inline SVG + CSS keyframes; JS only schedules the rare events and writes two CSS variables
 * for parallax. Everything pauses when the tab is hidden; prefers-reduced-motion gets a still scene.
 */
import { useEffect, useRef, useState, useId } from 'react'
import {
  ContainerShip, TankerShip, TugBoat, FishingBoat, Lighthouse, Stars, WaveLayer,
} from './Ships'

const rand = (a, b) => a + Math.random() * (b - a)
const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function useSvgId(p) { return `${p}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}` }

// ---------------------------------------------------------------- one vessel + its wake + reflections
/**
 * A vessel unit: [ wake (wakeLen × ship length) | ship ]. Width is set by the parent; height follows
 * the aspect ratio. The unit is shifted up so its waterline sits exactly on the parent's top edge.
 *  - side: 'right' (bow right, green sidelight) | 'left' (mirrored, red sidelight)
 *  - flow: seconds for the foam dashes to stream one pattern length (≈ ship speed in its own units)
 *  - line: wake line-weight multiplier (distant ships need a boost to read at all)
 */
function SceneVessel({ Ship, side = 'right', wakeLen = 1.4, flow = 1.6, line = 1, still = false, smoke = false, className = '', style }) {
  const m = Ship.meta
  const grad = useSvgId('wk')
  const clip = useSvgId('wl')
  const puff = useSvgId('pf')
  const ox = m.w * wakeLen
  const W = ox + m.w
  const H = m.wl + m.h * 0.62
  const wl = m.wl
  const sx = ox + m.stern
  const bx = ox + m.bow
  const L = m.bow - m.stern
  const len = sx
  const spread = m.h * 0.42
  const sw = m.h * 0.016 * line
  const dash = `${(m.h * 0.12).toFixed(1)} ${(m.h * 0.09).toFixed(1)}`
  const dl = (m.h * 0.21).toFixed(1)
  const sidelight = side === 'left' ? 'red' : 'green'
  const sideColor = sidelight === 'red' ? '#E07A6A' : '#5FB98B'
  const lights = m.lights.map(([x, y, c]) => [ox + x, y, c === 'side' ? sideColor : c])

  return (
    <div className={`vessel ${className}`}
      style={{ aspectRatio: `${W} / ${H}`, transform: `translateY(${(-wl / H) * 100}%)${side === 'left' ? ' scaleX(-1)' : ''}`, ...style }}>
      {/* water-attached layer: wake, bow wave, reflections (doesn't pitch with the ship) */}
      <svg className="vessel-water" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true"
        style={{ '--flow': `${flow}s`, '--dl': dl }}>
        <defs>
          <linearGradient id={grad} gradientUnits="userSpaceOnUse" x1={sx} y1="0" x2={Math.max(0, sx - len)} y2="0">
            <stop offset="0" style={{ stopColor: 'var(--ill-foam-c)', stopOpacity: 0.7 }} />
            <stop offset=".35" style={{ stopColor: 'var(--ill-foam-c)', stopOpacity: 0.3 }} />
            <stop offset="1" style={{ stopColor: 'var(--ill-foam-c)', stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        {!still && (
          <g stroke={`url(#${grad})`} fill="none" strokeLinecap="round">
            {/* far arm (foreshortened, rises towards the horizon) */}
            <path className="foam" d={`M${sx} ${wl - 0.4} Q${sx - len * 0.5} ${wl - spread * 0.2} 0 ${wl - spread * 0.32}`} strokeWidth={sw * 0.8} strokeDasharray={dash} />
            {/* near arm: two foam lines that drift apart as the wake ages */}
            <path className="foam" d={`M${sx} ${wl + 0.6} Q${sx - len * 0.45} ${wl + spread * 0.55} 0 ${wl + spread}`} strokeWidth={sw} strokeDasharray={dash} />
            <path className="foam f2" d={`M${sx - L * 0.08} ${wl + 1} Q${sx - len * 0.5} ${wl + spread * 0.74} 0 ${wl + spread * 1.32}`} strokeWidth={sw * 0.7} strokeDasharray={dash} opacity=".7" />
            {/* turbulent prop-wash straight astern */}
            <path className="foam f3" d={`M${sx + 3} ${wl + 0.3} C${sx - len * 0.2} ${wl + 1.8} ${sx - len * 0.38} ${wl + 0.6} ${sx - len * 0.6} ${wl + 2}`} strokeWidth={sw * 2.1} strokeDasharray={`${m.h * 0.3} ${m.h * 0.05}`} />
          </g>
        )}
        {!still && (
          <g className="bow-wave" fill="none" style={{ stroke: 'var(--ill-foam-c)' }} strokeLinecap="round">
            <path d={`M${bx - L * 0.035} ${wl - 0.2} Q${bx - L * 0.004} ${wl - m.h * 0.035} ${bx + m.h * 0.02} ${wl + 0.4}`} strokeWidth={sw * 1.2} opacity=".55" />
            <path d={`M${bx - L * 0.01} ${wl + 0.8} Q${bx - L * 0.07} ${wl + m.h * 0.07} ${bx - L * 0.16} ${wl + m.h * 0.1}`} strokeWidth={sw * 0.8} opacity=".28" />
          </g>
        )}
        {still && (
          <g fill="none" style={{ stroke: 'var(--ill-foam-c)' }} className="lap">
            <ellipse cx={ox + m.w / 2} cy={wl + 1} rx={m.w * 0.62} ry={m.h * 0.07} strokeWidth={sw * 0.8} />
            <ellipse cx={ox + m.w / 2} cy={wl + 1} rx={m.w * 0.62} ry={m.h * 0.07} strokeWidth={sw * 0.8} className="lap2" />
          </g>
        )}
        {/* reflections: each light becomes a broken vertical shimmer column on the swell */}
        <g className="refl-g">{lights.map(([x, y, c], i) => {
          const h = (wl - y) * 0.85 + m.h * 0.08
          return [0, 1, 2, 3].map((k) => {
            const t = k / 3
            const w = (m.h * 0.075) * (1 - t * 0.55)
            return (
              <rect key={`${i}-${k}`} className="refl" x={x - w / 2} y={wl + 1.5 + t * h} width={w} height={Math.max(0.6, m.h * 0.012)}
                fill={c} opacity={(0.55 - t * 0.42).toFixed(2)} style={{ animationDelay: `${(-(i * 0.7 + k * 0.37)).toFixed(2)}s` }} />
            )
          })
        })}</g>
      </svg>

      {/* the ship herself: heave + pitch about the waterline amidships */}
      <div className="vessel-heave">
        <div className="vessel-pitch" style={{ transformOrigin: `${((ox + m.w / 2) / W) * 100}% ${(wl / H) * 100}%` }}>
          <svg className="vessel-ship" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <clipPath id={clip}><rect x="0" y="-40" width={W} height={wl + 40.6} /></clipPath>
              <radialGradient id={puff}>
                <stop offset="0" style={{ stopColor: 'var(--ill-smoke-c)', stopOpacity: 0.45 }} />
                <stop offset="1" style={{ stopColor: 'var(--ill-smoke-c)', stopOpacity: 0 }} />
              </radialGradient>
            </defs>
            {smoke && m.funnel && (
              <g className="smoke" style={{ '--px': `${-m.w * 0.2}px`, '--py': `${-m.h * 0.26}px` }}>
                {[0, 1, 2, 3, 4].map((k) => (
                  <circle key={k} cx={ox + m.funnel[0]} cy={m.funnel[1]} r={m.h * 0.06} fill={`url(#${puff})`}
                    style={{ animationDelay: `${(-k * 2.2).toFixed(1)}s` }} />
                ))}
              </g>
            )}
            <g clipPath={`url(#${clip})`}>
              <Ship x={ox} y="0" width={m.w} height={m.h} sidelight={sidelight} />
            </g>
          </svg>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- rare moments
function Whale({ x, y, s }) {
  return (
    <div className="ev ev-whale" style={{ left: `${x}%`, top: `${y}%`, '--s': s }}>
      <div className="ev-inner">
        <svg className="whale-ripples" viewBox="0 0 160 20" aria-hidden="true">
          <ellipse className="rp rp1" cx="70" cy="6" rx="30" ry="3" />
          <ellipse className="rp rp2" cx="70" cy="6" rx="30" ry="3" />
          <ellipse className="rp rp3" cx="89" cy="6" rx="22" ry="2.4" />
          <ellipse className="rp rp4" cx="89" cy="6" rx="22" ry="2.4" />
        </svg>
        <div className="whale-blow">
          {Array.from({ length: 11 }, (_, i) => (
            <i key={i} style={{ '--bx': `${((i - 5) * 2.6 + rand(-1.5, 1.5)).toFixed(1)}px`, '--by': `${(-26 - rand(0, 16)).toFixed(1)}px`, animationDelay: `${(0.95 + i * 0.035).toFixed(2)}s` }} />
          ))}
        </div>
        <div className="whale-clip">
          <svg className="whale-back" viewBox="0 0 110 30" aria-hidden="true">
            <path d="M0 30 C4 24 9 19 15 15.4 L18.2 8.6 Q19.6 7 21.2 8.8 L24 13 C40 8.2 70 7.2 92 13.6 C100 16.6 106 23 110 30 Z"
              className="ill-sil ill-rim" strokeWidth=".8" />
            <path d="M30 13.6 C50 10.4 70 10.2 88 14" fill="none" className="ill-rim" strokeWidth=".6" />
          </svg>
          <svg className="whale-fluke" viewBox="0 0 80 50" aria-hidden="true">
            <path d="M40 50 C38.6 40 37.6 31 36.4 25 C29 23.4 15 19.2 3.4 8.4 C8 9 12.6 8.2 17.6 8.8 C24.6 9.6 30.4 12.2 34.4 15.6 C37 17.2 38.8 18.6 40 20.4 C41.2 18.6 43 17.2 45.6 15.6 C49.6 12.2 55.4 9.6 62.4 8.8 C67.4 8.2 72 9 76.6 8.4 C65 19.2 51 23.4 43.6 25 C42.4 31 41.4 40 40 50 Z"
              className="ill-sil ill-rim" strokeWidth=".8" strokeLinejoin="round" />
            <path d="M8 10.4 L11 12 M16 10.2 L18.4 12.4 M64 10.2 L61.6 12.4 M72 10.4 L69 12" className="ill-rim" strokeWidth=".7" />
          </svg>
        </div>
        <div className="whale-drips">
          {Array.from({ length: 9 }, (_, i) => (
            <i key={i} style={{ left: `${(4 + i * 6.5 + rand(-2, 2)).toFixed(0)}px`, animationDelay: `${(4.25 + rand(0, 0.9)).toFixed(2)}s` }} />
          ))}
        </div>
      </div>
    </div>
  )
}

function Dolphins({ x, y, s }) {
  return (
    <div className="ev ev-dolphins" style={{ left: `${x}%`, top: `${y}%`, '--s': s }}>
      <div className="ev-inner">
        <div className="dol-clip">
          {[0, 1, 2].map((i) => (
            <span key={i} className="dol-pivot" style={{ left: `${70 + i * 30 + (i === 1 ? -6 : 0)}px`, '--d': `${(i * 0.34 + (i === 2 ? 0.12 : 0)).toFixed(2)}s`, '--r': `${62 - i * 5}px` }}>
              <span className="dol-arm">
                <svg className="dol" viewBox="0 0 40 16" aria-hidden="true">
                  <path d="M1.5 9.6 C7 6 16 4 26 5.2 L28.6 1.4 Q29.6 .6 29.8 2 L30.2 5.8 C34 6.6 37 7.4 39.4 8.4 C36.6 9.2 33.6 9.4 30.6 9.6 C24.4 11.4 14.2 12 6.6 11 L1 14.4 Z"
                    className="ill-sil-2 ill-rim" strokeWidth=".7" strokeLinejoin="round" />
                </svg>
              </span>
              <i className="dol-splash out" />
              <i className="dol-splash in" />
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

function ShootingStar({ x, y, a }) {
  return <div className="ev ev-star" style={{ left: `${x}%`, top: `${y}%`, '--a': `${a}deg` }}><i /></div>
}

function Gulls({ y, dir }) {
  const birds = [[0, 0], [22, 9], [40, -4], [58, 12], [74, 3], [96, 15]]
  return (
    <div className={`ev ev-gulls ${dir < 0 ? 'rtl' : ''}`} style={{ top: `${y}%` }}>
      <div className="gull-drift">
        {birds.map(([bx, by], i) => (
          <svg key={i} className="gull" viewBox="0 0 14 6" style={{ left: bx, top: by, animationDelay: `${(-i * 0.23).toFixed(2)}s`, animationDuration: `${(0.62 + (i % 3) * 0.08).toFixed(2)}s` }} aria-hidden="true">
            <path d="M0.5 4.2 Q3.4 0.6 7 4 Q10.6 0.6 13.5 4.2" fill="none" className="ill-gull" strokeWidth="1" strokeLinecap="round" />
          </svg>
        ))}
      </div>
    </div>
  )
}

function useRareEvents(enabled) {
  const [events, setEvents] = useState([])
  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    const timers = new Set()
    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn() }, ms); timers.add(t) }
    const spawn = (type, dur, props) => {
      const id = `${type}-${Date.now()}-${Math.round(Math.random() * 1e6)}`
      setEvents((e) => [...e, { id, type, ...props }])
      later(() => setEvents((e) => e.filter((x) => x.id !== id)), dur)
    }
    const depth = (y) => 0.62 + ((y - 78) / 12) * 0.62 // nearer (lower) = larger
    const loop = (type, first, [min, max], dur, make) => {
      const tick = () => {
        if (!alive) return
        if (document.visibilityState === 'visible') spawn(type, dur, make())
        later(tick, rand(min, max))
      }
      later(tick, first)
    }
    loop('whale', rand(6500, 10000), [42000, 75000], 9500, () => { const y = rand(81, 88); return { x: rand(12, 46), y, s: depth(y) } })
    loop('dolphins', rand(17000, 23000), [30000, 55000], 3200, () => { const y = rand(79, 86); return { x: rand(10, 48), y, s: depth(y) } })
    loop('star', rand(4000, 9000), [14000, 32000], 1600, () => ({ x: rand(15, 85), y: rand(6, 30), a: rand(14, 30), dir: Math.random() < 0.5 ? 1 : -1 }))
    loop('gulls', rand(24000, 32000), [48000, 85000], 30000, () => ({ y: rand(34, 52), dir: Math.random() < 0.5 ? 1 : -1 }))
    return () => { alive = false; timers.forEach(clearTimeout) }
  }, [enabled])
  return events
}

// ---------------------------------------------------------------- the scene
export default function SeaScene() {
  const ref = useRef(null)
  const [reduced] = useState(prefersReduced)
  const events = useRareEvents(!reduced)

  // pause every animation while the tab is hidden
  useEffect(() => {
    const el = ref.current
    const sync = () => { if (el) el.toggleAttribute('data-hidden', document.visibilityState !== 'visible') }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])

  // very subtle pointer parallax: write --mx/--my (−1…1), rAF-throttled; CSS transitions smooth it
  useEffect(() => {
    if (reduced || !window.matchMedia?.('(pointer: fine)').matches) return undefined
    let raf = 0; let nx = 0; let ny = 0
    const onMove = (e) => {
      nx = (e.clientX / window.innerWidth) * 2 - 1
      ny = (e.clientY / window.innerHeight) * 2 - 1
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0
          ref.current?.style.setProperty('--mx', nx.toFixed(3))
          ref.current?.style.setProperty('--my', ny.toFixed(3))
        })
      }
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf) }
  }, [reduced])

  return (
    <div className="scene" ref={ref} aria-hidden="true">
      <Stars className="scene-stars" />
      <div className="scene-sun" />
      <Lighthouse className="scene-lighthouse" />
      <div className="scene-horizon" />
      <div className="scene-sea">
        <WaveLayer stroke="var(--ill-wave)" strokeWidth={1} height={26} amp={4} wl={720} speed={140} className="w1" />
        <WaveLayer stroke="var(--ill-wave)" strokeWidth={1} height={34} amp={6} wl={480} speed={110} reverse className="w2" />
        <WaveLayer stroke="var(--ill-wave)" strokeWidth={1.1} height={46} amp={9} wl={360} speed={85} className="w3" />
        <WaveLayer stroke="var(--ill-wave)" strokeWidth={1.2} height={60} amp={12} wl={480} speed={70} reverse className="w4" />
        <WaveLayer stroke="var(--ill-wave)" strokeWidth={1.3} height={80} amp={16} wl={720} speed={55} className="w5" />
      </div>

      {/* far lane — a feeder container ship hull-up on the horizon, heading right */}
      <div className="lane lane-far">
        <div className="lane-mover">
          <SceneVessel Ship={ContainerShip} side="right" flow={1.7} line={2.6} smoke />
        </div>
      </div>
      {/* mid lane — a laden tanker heading left (port side towards us → red sidelight) */}
      <div className="lane lane-mid">
        <div className="lane-mover rtl">
          <SceneVessel Ship={TankerShip} side="left" flow={1.5} line={1.5} smoke />
        </div>
      </div>
      {/* near lane — the big box ship with an escort tug on her near quarter */}
      <div className="lane lane-near">
        <div className="lane-mover">
          <SceneVessel Ship={ContainerShip} side="right" flow={1.6} smoke />
          <SceneVessel Ship={TugBoat} side="right" flow={0.9} line={1.3} className="tug" smoke />
        </div>
      </div>
      {/* a trawler lying to her nets, bobbing in the foreground */}
      <div className="lane lane-fisher">
        <div className="fisher-drift">
          <SceneVessel Ship={FishingBoat} wakeLen={0.35} still className="fisher" />
        </div>
      </div>

      {events.map((e) => {
        if (e.type === 'whale') return <Whale key={e.id} {...e} />
        if (e.type === 'dolphins') return <Dolphins key={e.id} {...e} />
        if (e.type === 'star') return <ShootingStar key={e.id} {...e} />
        if (e.type === 'gulls') return <Gulls key={e.id} {...e} />
        return null
      })}
    </div>
  )
}

/**
 * Dashboard "voyage strip": one real vessel at a time sailing along a hand-drawn swell between its
 * origin and destination port codes, placed by its live `progress`. Cycles through the fleet every
 * few seconds (pauses on hover / hidden tab); the little ship sails to the next vessel's position.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../utils'

const VB_W = 1000
const H = 40 // px — the SVG is exactly this tall, so y units are pixels
const CYCLE_MS = 7000
const SAIL_MS = 1200

// Deterministic, slightly irregular swell (sum of incommensurate sines reads as hand-drawn).
const swellY = (x) => 25 + 3.4 * Math.sin((x / VB_W) * Math.PI * 2 * 6.5 + 0.6) + 1.3 * Math.sin(x * 0.0291 + 1.7) + 0.6 * Math.sin(x * 0.083)
const SWELL = (() => {
  let d = ''
  for (let x = 0; x <= VB_W; x += 6) d += `${x ? ' L' : 'M'}${x} ${swellY(x).toFixed(2)}`
  return d
})()
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)
const etaShort = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function VoyageStrip({ vessels }) {
  const list = useMemo(
    () => (vessels || []).filter((v) => v.origin && v.destination && Number.isFinite(Number(v.progress))).sort((a, b) => a.id - b.id),
    [vessels],
  )
  const [idx, setIdx] = useState(0)
  const [hover, setHover] = useState(false)
  const v = list.length ? list[idx % list.length] : null
  const target = v ? Math.min(1, Math.max(0, Number(v.progress))) : 0

  // animated progress along the line
  const [p, setP] = useState(target)
  const pRef = useRef(target)
  useEffect(() => {
    const from = pRef.current
    if (reducedMotion() || Math.abs(from - target) < 1e-4) { pRef.current = target; setP(target); return undefined }
    let raf = 0
    const t0 = performance.now()
    const step = (t) => {
      const k = Math.min(1, (t - t0) / SAIL_MS)
      const val = from + (target - from) * ease(k)
      pRef.current = val
      setP(val)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, v?.id])

  // auto-cycle
  useEffect(() => {
    if (list.length < 2 || hover || reducedMotion()) return undefined
    const t = setInterval(() => { if (document.visibilityState === 'visible') setIdx((i) => (i + 1) % list.length) }, CYCLE_MS)
    return () => clearInterval(t)
  }, [list.length, hover])

  // track width, for the ship's tilt on the slope
  const trackRef = useRef(null)
  const [w, setW] = useState(800)
  useEffect(() => {
    const el = trackRef.current
    if (!el || !window.ResizeObserver) return undefined
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width || 800))
    ro.observe(el)
    return () => ro.disconnect()
  }, [v != null])

  if (!v) return null
  const x = p * VB_W
  const y = swellY(x)
  const slope = (swellY(Math.min(VB_W, x + 4)) - swellY(Math.max(0, x - 4))) / (8 * (w / VB_W))
  const angle = (Math.atan(slope) * 180) / Math.PI
  const pct = Math.round(target * 100)
  const togo = v.distance_nm != null ? (1 - target) * v.distance_nm : null

  return (
    <div className="voyage card" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="voyage-head">
        <div key={v.id} className="voyage-label">
          <b>{v.name}</b>
          <span className="voyage-sep">·</span><span className="mono">{v.origin} → {v.destination}</span>
          <span className="voyage-sep">·</span><span className="voyage-pct">{pct}%</span>
          <span className="voyage-sep">·</span><span>ETA {etaShort(v.eta_predicted || v.eta_scheduled)}</span>
          {togo != null && <span className="voyage-sub">{fmt(togo)} nm to go{v.route_name ? ` · ${v.route_name}` : ''}</span>}
        </div>
        <div className="voyage-dots" role="tablist" aria-label="Choose vessel">
          {list.map((s, i) => (
            <button key={s.id} type="button" role="tab" aria-selected={i === idx % list.length} title={s.name}
              className={i === idx % list.length ? 'on' : ''} onClick={() => setIdx(i)} />
          ))}
        </div>
      </div>

      <div className="voyage-track" ref={trackRef}>
        <svg className="voyage-sea" viewBox={`0 0 ${VB_W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id="voy-done"><rect x="0" y="0" width={x} height={H} /></clipPath>
            <clipPath id="voy-todo"><rect x={x} y="0" width={VB_W - x} height={H} /></clipPath>
          </defs>
          <path d={SWELL} className="voy-todo" clipPath="url(#voy-todo)" vectorEffect="non-scaling-stroke" />
          <path d={SWELL} className="voy-done" clipPath="url(#voy-done)" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="voy-port start" style={{ top: swellY(0) }} title={v.origin_name}><i /><em>{v.origin}</em></span>
        <span className="voy-port end" style={{ top: swellY(VB_W) }} title={v.destination_name}><i /><em>{v.destination}</em></span>
        <span className="voy-ship" style={{ left: `${p * 100}%`, top: y, transform: `translate(-62%, -86%) rotate(${angle.toFixed(2)}deg)` }}>
          <span className="voy-bob">
            <svg viewBox="0 0 46 22" aria-hidden="true">
              <path d="M2 13.5 H38 Q42 13.2 45 11 L41.5 19 H6 Q3.4 17 2 13.5 Z" fill="#0B2236" stroke="#67E8F9" strokeWidth="1.1" strokeLinejoin="round" />
              <path d="M6.5 13.5 V7.2 H8.6 V4.6 H15.4 V7.2 H16.6 V13.5" fill="#0B2236" stroke="#67E8F9" strokeWidth="1" strokeLinejoin="round" />
              <path d="M19 13.5 V9.6 H24.6 V13.5 M25.4 13.5 V8.4 H31 V13.5 M31.8 13.5 V10.4 H36.4 V13.5" fill="none" stroke="#2DD4BF" strokeWidth=".9" />
              <path d="M11.8 4.6 V1.2" stroke="#67E8F9" strokeWidth=".9" />
              <circle cx="11.8" cy="1.2" r="1" fill="#F8FAFC" />
              <circle cx="16" cy="6.4" r=".9" fill="#34D399" />
            </svg>
          </span>
          <span className="voy-wake" />
        </span>
      </div>
    </div>
  )
}

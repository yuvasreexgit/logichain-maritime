import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { TinyShip, useReducedMotion } from './TinyShips'

/**
 * Voyage scroll: a small container ship sails down a dotted sea route in a narrow lane along the
 * right edge of the content area, its position tied to how far the page is scrolled
 * (0 = top harbour, 1 = the quay at the bottom, where she docks and lets off a puff of steam).
 * Buoys and a lighthouse (whose beam fades in as she passes) mark the way.
 *
 * The window is the scroller (sidebar + topbar are sticky). One passive scroll listener schedules a
 * single rAF; the frame does all reads first, then writes transforms only. Path geometry is
 * recomputed on resize, and a ResizeObserver on the content re-runs it when page height changes
 * (route changes, data arriving). Hidden below 1100 px by CSS.
 */
const LANE_W = 60
const MID = LANE_W / 2
const TOP_PAD = 16 // inside the lane
const BOT_PAD = 40 // room for the quay
const MARKS = { red: 0.2, green: 0.43, light: 0.66 }
const DOCK_AT = 0.98
const MAX_TILT = 38 // degrees: the route runs mostly "down the page", so the side-view ship only leans

function routePath(h) {
  const y0 = TOP_PAD
  const y1 = Math.max(y0 + 60, h - BOT_PAD)
  const n = Math.max(2, Math.round((y1 - y0) / 230))
  const dy = (y1 - y0) / n
  const xs = Array.from({ length: n + 1 }, (_, k) => (k === 0 || k === n ? MID : k % 2 ? MID - 16 : MID + 16))
  let d = `M${MID} ${y0}`
  for (let k = 1; k <= n; k++) {
    const ya = y0 + (k - 1) * dy
    const yb = y0 + k * dy
    d += ` C${xs[k - 1]} ${(ya + dy * 0.5).toFixed(1)} ${xs[k]} ${(yb - dy * 0.5).toFixed(1)} ${xs[k]} ${yb.toFixed(1)}`
  }
  return d
}

export default function VoyageScroll() {
  const { pathname } = useLocation()
  const reduced = useReducedMotion()
  const laneRef = useRef(null)
  const pathRef = useRef(null)
  const shipRef = useRef(null)
  const flipRef = useRef(null)
  const beamRef = useRef(null)
  const geo = useRef({ len: 0, laneTop: 0 })
  const state = useRef({ facing: 1, docked: '', pop: null })
  const [h, setH] = useState(() => Math.max(200, window.innerHeight - 92))
  const [marks, setMarks] = useState(null)

  // lane height follows the viewport
  useEffect(() => {
    const onResize = () => setH(Math.max(200, window.innerHeight - 92))
    window.addEventListener('resize', onResize, { passive: true })
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // measure the path once its d changes: length + marker positions
  useLayoutEffect(() => {
    const p = pathRef.current
    if (!p) return
    const len = p.getTotalLength()
    geo.current.len = len
    const at = (f, side) => {
      const pt = p.getPointAtLength(f * len)
      const off = side ?? (pt.x < MID ? 1 : -1)
      return { x: pt.x + off * 15, y: pt.y }
    }
    const end = p.getPointAtLength(len)
    setMarks({ red: at(MARKS.red), green: at(MARKS.green), light: at(MARKS.light), end: { x: end.x, y: end.y } })
  }, [h])

  // scroll → ship
  useEffect(() => {
    let raf = 0
    const frame = () => {
      raf = 0
      const p = pathRef.current; const ship = shipRef.current; const lane = laneRef.current
      if (!p || !ship || !lane || !geo.current.len) return
      // ---- reads
      const doc = document.documentElement
      const max = doc.scrollHeight - window.innerHeight
      const short = max < 24
      let prog = short ? 0 : Math.min(1, Math.max(0, window.scrollY / max))
      const docked = short ? 'top' : prog >= DOCK_AT ? 'quay' : ''
      if (docked === 'quay') prog = 1
      const len = geo.current.len
      const pt = p.getPointAtLength(prog * len)
      const a = p.getPointAtLength(Math.max(0, prog * len - 3))
      const b = p.getPointAtLength(Math.min(len, prog * len + 3))
      const laneTop = lane.getBoundingClientRect().top
      let cards = null
      if (!reduced && !docked) {
        const shipY = laneTop + pt.y
        const shipX = lane.getBoundingClientRect().left
        let best = null; let bestD = Infinity
        document.querySelectorAll('.content .card').forEach((c) => {
          const r = c.getBoundingClientRect()
          if (r.height < 40 || shipY < r.top - 12 || shipY > r.bottom + 12) return
          const d = shipX - r.right // the card in the column next to the lane wins
          if (d >= 0 && d < bestD) { bestD = d; best = c }
        })
        cards = best
      }
      // ---- writes
      const dx = b.x - a.x; const dy = b.y - a.y
      if (Math.abs(dx) > 0.6) state.current.facing = dx >= 0 ? 1 : -1
      const facing = docked ? 1 : state.current.facing
      let ang = (Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI // 0 = level, +90 = straight down
      // level off leaving the harbour and coming alongside the quay
      const ease = Math.min(1, prog / 0.04, (1 - prog) / 0.06)
      ang = docked ? 0 : Math.max(-MAX_TILT, Math.min(MAX_TILT, ang)) * Math.max(0, ease)
      ship.style.transform = `translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px) rotate(${(facing * ang).toFixed(1)}deg)`
      if (flipRef.current) flipRef.current.style.transform = facing < 0 ? 'scaleX(-1)' : ''
      if (beamRef.current) {
        const near = Math.max(0, 1 - Math.abs(prog - MARKS.light) / 0.09)
        beamRef.current.style.opacity = near.toFixed(2)
      }
      if (state.current.docked !== docked) {
        state.current.docked = docked
        lane.dataset.docked = docked
      }
      if (state.current.pop !== cards) {
        state.current.pop?.classList.remove('vs-pop')
        if (cards && !cards.querySelector('.leaflet-container, .modal-backdrop')) cards.classList.add('vs-pop')
        state.current.pop = cards
      }
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(frame) }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    const content = document.querySelector('.content')
    const ro = typeof ResizeObserver !== 'undefined' && content ? new ResizeObserver(schedule) : null
    if (ro) ro.observe(content)
    schedule()
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      ro?.disconnect()
      if (raf) cancelAnimationFrame(raf)
      state.current.pop?.classList.remove('vs-pop')
      state.current.pop = null
    }
  }, [h, pathname, reduced, marks])

  const d = routePath(h)
  return (
    <div ref={laneRef} className={`voyage-scroll${reduced ? ' still' : ''}`} style={{ height: h }} aria-hidden="true">
      <svg className="vs-route" width={LANE_W} height={h} viewBox={`0 0 ${LANE_W} ${h}`} overflow="visible">
        <path ref={pathRef} d={d} className="vs-path" />
        {/* top harbour: a short breakwater */}
        <path className="vs-pier" d={`M${MID - 13} ${TOP_PAD - 6} H${MID + 13}`} />
        {marks && (
          <>
            <g transform={`translate(${marks.red.x} ${marks.red.y})`}><g className="vs-buoy-bob">
              <path className="vs-buoy-red" d="M-3 3 L0 -5 L3 3 Z" /><path className="vs-buoy-base" d="M-3.6 3 H3.6" />
            </g></g>
            <g transform={`translate(${marks.green.x} ${marks.green.y})`}><g className="vs-buoy-bob" style={{ animationDelay: '-1.3s' }}>
              <rect className="vs-buoy-green" x="-2.6" y="-4.6" width="5.2" height="7.6" rx=".6" /><path className="vs-buoy-base" d="M-3.6 3 H3.6" />
            </g></g>
            <g transform={`translate(${marks.light.x} ${marks.light.y})`}>
              <g ref={beamRef} className="vs-beam" style={{ opacity: 0 }}>
                <path d={marks.light.x > MID ? 'M0 -11 L-34 -22 L-34 0 Z' : 'M0 -11 L34 -22 L34 0 Z'} />
              </g>
              <path className="vs-lh-tower" d="M-2.6 4 L-1.8 -9 H1.8 L2.6 4 Z" />
              <rect className="vs-lh-band" x="-2.2" y="-4" width="4.4" height="2" />
              <rect className="vs-lh-lamp" x="-1.6" y="-12" width="3.2" height="2.8" rx=".5" />
              <path className="vs-lh-roof" d="M-2.4 -12 L0 -14.6 L2.4 -12 Z" />
              <path className="vs-rock" d="M-6 5 Q-3 2 0 3.2 Q3 2 6 5 Z" />
            </g>
            {/* the quay: a pier with two bollards and a crane */}
            <g transform={`translate(${marks.end.x} ${marks.end.y})`}>
              <path className="vs-quay" d="M-27 2.2 H27 V6.4 H-27 Z" />
              <path className="vs-bollard" d="M-22 2.2 V0.4 M22 2.2 V0.4" />
              <path className="vs-crane" d="M24 2.2 V-17 H9 M24 -17 L28 -12.5 M12.5 -17 V-11" />
            </g>
          </>
        )}
      </svg>
      <div ref={shipRef} className="vs-ship">
        <div ref={flipRef} className="vs-flip">
          <div className="vs-bob"><TinyShip type="container" width={30} /></div>
          <span className="vs-puff"><i /><i /><i /></span>
        </div>
      </div>
    </div>
  )
}

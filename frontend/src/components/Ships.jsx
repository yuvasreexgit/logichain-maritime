/**
 * Maritime illustrations: brand mark, scene vessels, small ships and signal flags.
 * Everything is inline SVG + CSS keyframes. Colours come from theme tokens via classes
 * (see delight.css "illustration paint"), so the art follows light/dark and the accent colour.
 */
import { useId } from 'react'

/** Static fallbacks for code that still wants plain hex values. */
export const PALETTE = {
  accent: '#0F8183', danger: '#B3261E', warn: '#9A5B00', success: '#1E7A48', info: '#2463A6', violet: '#6B4FA0',
}

/** Unique, CSS-safe id for SVG <defs> (React's useId contains colons). */
function useSvgId(prefix) {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
}

// ---------------------------------------------------------------- brand mark
/** Glyph of the mark on a 48 grid: a coaster in profile whose bridge + hull form an "L", one box on deck. */
const GLYPH = (
  <>
    <rect x="12" y="10" width="8.5" height="23" rx="1.5" />
    <rect x="23.5" y="20" width="11" height="9.5" rx="1.5" />
    <path d="M9 32H40L35.5 39.5H14Q10.5 37.5 9 32Z" />
  </>
)
const TILE_KNOCKOUT = 'M11 0H37A11 11 0 0 1 48 11V37A11 11 0 0 1 37 48H11A11 11 0 0 1 0 37V11A11 11 0 0 1 11 0Z'
  + 'M13.5 10A1.5 1.5 0 0 0 12 11.5V32H9Q10.5 37.5 14 39.5H35.5L40 32H20.5V11.5A1.5 1.5 0 0 0 19 10Z'
  + 'M25 20A1.5 1.5 0 0 0 23.5 21.5V28A1.5 1.5 0 0 0 25 29.5H33A1.5 1.5 0 0 0 34.5 28V21.5A1.5 1.5 0 0 0 33 20Z'

/**
 * LogiChain mark: a small coaster seen side-on — the bridge and hull read as an "L", a single
 * container on deck. Flat, one colour (currentColor), legible down to 16 px.
 *  - variant "tile" (default): a rounded tile with the ship knocked out
 *  - variant "glyph": the ship alone
 */
export function ShipLogo({ size = 40, className = '', variant = 'tile' }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={`logo-mark ${className}`} aria-hidden="true" fill="currentColor">
      {variant === 'glyph' ? GLYPH : <path d={TILE_KNOCKOUT} fillRule="evenodd" />}
    </svg>
  )
}

/** Mark + wordmark lockup: "LogiChain" with a plain "Maritime" label. */
export function BrandLockup({ size = 36, className = '' }) {
  return (
    <div className={`lockup ${className}`}>
      <ShipLogo size={size} />
      <div className="lockup-text">
        <div className="lockup-name">LogiChain</div>
        <div className="lockup-sub">Maritime</div>
      </div>
    </div>
  )
}

/**
 * Small side-view coaster (46 × 22, bow right) used by the sidebar, the voyage strip and the
 * loader: solid hull, bridge, three boxes (two in the accent colour).
 */
export function MiniShip({ width, height, className = '', children }) {
  return (
    <svg viewBox="0 0 46 22" width={width} height={height} className={className} aria-hidden="true">
      <path className="mh" d="M2 13.5 H38 Q42 13.2 45 11 L41.5 19 H6 Q3.4 17 2 13.5 Z" />
      <path className="ms" d="M6.5 13.6 V7.2 H8.6 V4.6 H15.4 V7.2 H16.6 V13.6 Z" />
      <rect className="mb" x="19" y="9.4" width="5.6" height="4.2" rx=".5" />
      <rect className="mb-2" x="25.4" y="8.2" width="5.6" height="5.4" rx=".5" />
      <rect className="mb" x="31.8" y="10.2" width="4.6" height="3.4" rx=".5" />
      <path d="M11.8 4.6 V1.2" stroke="var(--mini-house)" style={{ stroke: 'var(--mini-house)' }} strokeWidth=".9" />
      {children}
    </svg>
  )
}

// ---------------------------------------------------------------- container ship silhouette
// Deterministic stack heights so the profile looks natural but never changes between renders.
const STACKS = [3, 4, 4, 3, 4, 4, 2, 4, 3, 4, 4, 3, 4, 3, 2]
const boxClass = (i, t) => {
  const k = (i * 7 + t * 3) % 6
  return k === 0 || k === 3 ? 'ill-box-acc' : k === 1 ? 'ill-box-2' : 'ill-box'
}

/**
 * Side-view container ship silhouette (bow to the right). Some boxes are painted in the accent
 * colour and the boot-topping stripe follows it too. Navigation lights as seen from abeam: forward
 * (low) + aft (high) white masthead lights and ONE sidelight — green heading right, red heading left.
 * Lights only show at night (dark theme).
 */
export function ContainerShip({ className = '', style, lights = true, sidelight = 'green', ...rest }) {
  const side = sidelight === 'red' ? '#E07A6A' : '#5FB98B'
  return (
    <svg viewBox="0 0 600 112" className={className} style={style} aria-hidden="true" {...rest}>
      {/* container stacks */}
      <g stroke="var(--ill-sil)" style={{ stroke: 'var(--ill-sil)' }} strokeWidth=".9">
        {STACKS.map((tiers, i) => {
          const x = 134 + i * 27
          return Array.from({ length: tiers }, (_, t) => (
            <rect key={`${i}-${t}`} className={boxClass(i, t)} x={x} y={68 - (t + 1) * 9.5} width="25" height="9" rx=".6" />
          ))
        })}
      </g>

      {/* superstructure + funnel */}
      <path className="ill-sil-2 ill-rim" d="M62 68 V36 H68 V24 H120 V36 H126 V68 Z" strokeWidth=".8" />
      <path className="ill-sil ill-rim" d="M38 68 L42 30 H58 V68 Z" strokeWidth=".8" />
      <path className="ill-mast" d="M94 24 V8 M86 13 H102" strokeWidth="1" fill="none" />
      {/* bow mast */}
      <path className="ill-mast" d="M566 64 V36" strokeWidth="1" />

      {/* hull */}
      <path className="ill-sil" d="M16 68 H548 Q572 66 592 58 L570 102 H44 Q30 94 22 80 Z" />
      <path className="ill-rim" d="M16 68 H548 Q572 66 592 58" fill="none" strokeWidth="1" />
      {/* boot-topping stripe in the accent colour */}
      <path className="ill-stripe" d="M40 94 H574" strokeWidth="2" />

      {lights && (
        <g>
          {/* bridge windows */}
          {[72, 80, 88, 96, 104, 112].map((x) => <rect key={x} className="ill-win" x={x} y="27.5" width="5" height="2.2" rx=".5" />)}
          {[76, 92, 108].map((x) => <rect key={x} className="ill-win" x={x} y="44" width="4" height="2" rx=".5" style={{ opacity: 'calc(.15 + .3 * var(--light-opacity))' }} />)}
          <circle className="nav-light nl-white" cx="566" cy="35" r="2.1" fill="#F3F1EA" />
          <circle className="nav-light nl-white nl-slow" cx="94" cy="7" r="1.8" fill="#F3F1EA" />
          <circle className={`nav-light ${sidelight === 'red' ? 'nl-red' : 'nl-green'}`} cx="125" cy="31" r="2" fill={side} />
        </g>
      )}
    </svg>
  )
}

// ---------------------------------------------------------------- lighthouse
/** Slim lighthouse on a headland; at night (dark theme) a soft warm beam sweeps slowly. */
export function Lighthouse({ className = '', style }) {
  const beam = useSvgId('lh-beam')
  const glow = useSvgId('lh-glow')
  return (
    <svg viewBox="0 0 160 260" className={className} style={style} aria-hidden="true" overflow="visible">
      <defs>
        <linearGradient id={beam} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#F2E7CB" stopOpacity=".32" />
          <stop offset=".35" stopColor="#F2E7CB" stopOpacity=".08" />
          <stop offset="1" stopColor="#F2E7CB" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#F6E9C6" stopOpacity=".85" />
          <stop offset=".45" stopColor="#F6E9C6" stopOpacity=".12" />
          <stop offset="1" stopColor="#F6E9C6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="ill-beam">
        <path d="M80 62 L900 -40 L900 150 Z" fill={`url(#${beam})`} />
      </g>
      <circle cx="80" cy="62" r="18" fill={`url(#${glow})`} className="ill-lamp" />
      {/* tower with day-mark bands in the accent colour */}
      <path className="ill-sil ill-rim" d="M68 210 L72 84 H88 L92 210 Z" strokeWidth=".8" />
      <path className="ill-box-acc" d="M70.3 160 L71 136 H89 L89.7 160 Z" style={{ opacity: 0.85 }} />
      <path className="ill-box-acc" d="M69.3 196 L69.9 178 H90.1 L90.7 196 Z" style={{ opacity: 0.85 }} />
      <rect className="ill-sil ill-rim" x="66" y="78" width="28" height="6" rx="1" strokeWidth=".8" />
      <rect className="ill-sil-2 ill-rim" x="72" y="56" width="16" height="22" rx="1.5" strokeWidth=".8" />
      <rect className="ill-win" x="75" y="60" width="10" height="14" rx="1" />
      <path className="ill-sil ill-rim" d="M70 56 L80 44 L90 56 Z" strokeWidth=".8" />
      {/* headland */}
      <path className="ill-sil ill-rim" d="M-20 262 Q4 220 40 214 Q62 204 96 208 Q132 204 160 228 L170 262 Z" strokeWidth=".8" />
    </svg>
  )
}

// ---------------------------------------------------------------- stars
function lcg(seed) {
  let s = seed
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 }
}
const STAR_FIELD = (() => {
  const r = lcg(7)
  return Array.from({ length: 90 }, (_, i) => ({
    x: r() * 1000, y: r() * 420, rad: r() < 0.12 ? 1.2 : 0.4 + r() * 0.5, o: 0.2 + r() * 0.55, tw: i % 7 === 0,
  }))
})()

/** Faint star field (preserveAspectRatio slice so it fills any container). Hidden in daylight. */
export function Stars({ className = '', style }) {
  return (
    <svg viewBox="0 0 1000 420" preserveAspectRatio="xMidYMid slice" className={className} style={style} aria-hidden="true">
      {STAR_FIELD.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.rad} fill="#E6ECEC" opacity={s.o} className={s.tw ? 'star-tw' : undefined}
          style={s.tw ? { animationDelay: `${(i % 9) * -0.8}s` } : undefined} />
      ))}
    </svg>
  )
}

// ---------------------------------------------------------------- waves
function wavePath(width, amp, wl, base, h, closed = true) {
  let d = `M0 ${base}`
  for (let x = 0; x < width; x += wl) {
    d += ` Q${x + wl / 4} ${base - amp} ${x + wl / 2} ${base} T${x + wl} ${base}`
  }
  return closed ? `${d} V${h} H0 Z` : d
}

/**
 * One scrolling wave band. The SVG is 200% wide and contains two identical periods,
 * so translating it by -50% loops seamlessly (wavelength must divide 1440).
 *  - color: fill colour (omit for a pure line) — any CSS colour, including var(--token)
 *  - stroke: optional crest line colour
 */
export function WaveLayer({
  color, stroke, strokeWidth = 1.2, height = 80, amp = 14, wl = 360, speed = 24, reverse = false, className = '', style,
}) {
  return (
    <div className={`wave-layer ${className}`} style={{ height, ...style }} aria-hidden="true">
      <svg viewBox="0 0 2880 100" preserveAspectRatio="none"
        style={{ animationDuration: `${speed}s`, animationDirection: reverse ? 'reverse' : 'normal' }}>
        {color && <path d={wavePath(2880, amp, wl, 30, 100)} style={{ fill: color }} />}
        {stroke && <path d={wavePath(2880, amp, wl, 30, 100, false)} fill="none" style={{ stroke }} strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" />}
      </svg>
    </div>
  )
}

/**
 * Loading indicator: a little coaster steaming across a hand-drawn swell, pitching as she goes.
 * (Kept under the old export name so every <Loading /> picks it up.)
 */
export function BobbingShip({ size = 56 }) {
  const w = Math.round(size * 2.3)
  return (
    <span className="ship-loader" style={{ width: w, height: Math.round(size * 0.62) }} aria-hidden="true">
      <svg className="sl-sea" viewBox="0 0 260 20" preserveAspectRatio="none">
        <path d="M0 11 C9 8.6 17 8.9 26 11.2 S43 13.4 52 10.8 S69 8.4 78 11.1 S95 13.2 104 10.9 S121 8.7 130 11
                 C139 8.6 147 8.9 156 11.2 S173 13.4 182 10.8 S199 8.4 208 11.1 S225 13.2 234 10.9 S251 8.7 260 11"
          fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="sl-run">
        <span className="sl-bob">
          <MiniShip className="sl-ship" />
          <span className="sl-foam" />
        </span>
      </span>
    </span>
  )
}

// ---------------------------------------------------------------- scene vessels (side view, bow right)
const SIDE = { green: '#5FB98B', red: '#E07A6A' }
const WHITE = '#F3F1EA'

/** Long low crude tanker: aft accommodation, catwalk, forward mast. 400 × 60, waterline y = 52. */
export function TankerShip({ sidelight = 'green', ...rest }) {
  const side = SIDE[sidelight] || SIDE.green
  return (
    <svg viewBox="0 0 400 60" aria-hidden="true" {...rest}>
      <path className="ill-sil" d="M6 40 H372 Q388 39 398 33 L387 58 H22 Q12 51 6 40 Z" />
      <path className="ill-rim" d="M6 40 H372 Q388 39 398 33" fill="none" strokeWidth=".9" />
      <path className="ill-stripe" d="M20 53.5 H385" strokeWidth="1.6" />
      <path className="ill-mast" d="M70 37.6 H358" strokeWidth="1.1" />
      <path className="ill-mast" d="M90 37.6 V35.4 M130 37.6 V35.4 M170 37.6 V35.4 M210 37.6 V35.4 M250 37.6 V35.4 M290 37.6 V35.4 M330 37.6 V35.4" strokeWidth=".8" />
      <rect className="ill-sil ill-rim" x="196" y="33" width="10" height="5" strokeWidth=".6" />
      <path className="ill-sil-2 ill-rim" d="M18 40 V20 H24 V12.5 H58 V20 H63 V40 Z" strokeWidth=".7" />
      <path className="ill-sil ill-rim" d="M26 12.5 L28.2 3.5 H37.6 L38.6 12.5 Z" strokeWidth=".7" />
      <path className="ill-mast" d="M45 12.5 V2 M40.5 5 H49.5 M372 39 V17.5" strokeWidth=".8" fill="none" />
      {[29, 34, 39, 44, 49, 54].map((x) => <rect key={x} className="ill-win" x={x} y="14.6" width="3" height="1.4" />)}
      {[30, 40, 50].map((x) => <rect key={x} className="ill-win" x={x} y="25" width="2.6" height="1.3" style={{ opacity: 'calc(.15 + .3 * var(--light-opacity))' }} />)}
      <circle className="nav-light nl-white" cx="372" cy="16.8" r="1.5" fill={WHITE} />
      <circle className="nav-light nl-white" cx="45" cy="1.6" r="1.4" fill={WHITE} />
      <circle className={`nav-light ${sidelight === 'red' ? 'nl-red' : 'nl-green'}`} cx="62" cy="19.4" r="1.5" fill={side} />
    </svg>
  )
}
TankerShip.meta = { w: 400, h: 60, wl: 52, stern: 8, bow: 396, funnel: [33, 3], lights: [[372, 16.8, WHITE], [45, 1.6, WHITE], [62, 19.4, 'side']] }

/** Harbour tug: big fendered bow, tall wheelhouse, accent hull band. 90 × 40, waterline 34. */
export function TugBoat({ sidelight = 'green', ...rest }) {
  const side = SIDE[sidelight] || SIDE.green
  return (
    <svg viewBox="0 0 90 40" aria-hidden="true" {...rest}>
      <path className="ill-sil" d="M4 26 H70 Q82 25.4 88 20.5 L82.5 38 H10 Q5.6 33 4 26 Z" />
      <path className="ill-rim" d="M4 26 H70 Q82 25.4 88 20.5" fill="none" strokeWidth=".9" />
      <path d="M84 22.6 Q87.5 26 85.4 31" fill="none" stroke="rgba(0,0,0,.4)" strokeWidth="3.2" strokeLinecap="round" />
      <path className="ill-stripe" d="M6 29.5 H80" strokeWidth="2.2" />
      <path className="ill-sil-2 ill-rim" d="M30 26 V14 H55 V26 Z M34 14 V8.5 H50 V14" strokeWidth=".7" />
      <path className="ill-sil ill-rim" d="M19.5 26 L21.6 13.4 H27.6 L28.6 26 Z" strokeWidth=".7" />
      <path className="ill-mast" d="M44 8.5 V1.5" strokeWidth=".8" />
      {[35.5, 40, 44.5, 49].map((x) => <rect key={x} className="ill-win" x={x} y="10.4" width="2.6" height="1.6" />)}
      <circle className="nav-light nl-white" cx="44" cy="1.6" r="1.3" fill={WHITE} />
      <circle className={`nav-light ${sidelight === 'red' ? 'nl-red' : 'nl-green'}`} cx="54" cy="12.2" r="1.25" fill={side} />
    </svg>
  )
}
TugBoat.meta = { w: 90, h: 40, wl: 34, stern: 6, bow: 86, funnel: [24, 13], lights: [[44, 1.6, WHITE], [54, 12.2, 'side']] }

/**
 * Small trawler lying to her nets: green-over-white all-round lights at the masthead (the real
 * COLREGS signal for a vessel engaged in trawling) and a warm work lantern swinging by the cabin.
 * 70 × 44, waterline 38.
 */
// eslint-disable-next-line no-unused-vars
export function FishingBoat({ sidelight, ...props }) {
  const glow = useSvgId('fb-glow')
  return (
    <svg viewBox="0 0 70 44" aria-hidden="true" overflow="visible" {...props}>
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#F3D79A" stopOpacity=".8" />
          <stop offset=".3" stopColor="#E3B565" stopOpacity=".25" />
          <stop offset="1" stopColor="#E3B565" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path className="ill-mast" d="M40 31 V5 M40 8.5 L62 27.5 M40 6.5 L9 29" strokeWidth=".7" fill="none" />
      <path className="ill-sil" d="M2 29.5 Q30 33.2 59 28 Q65 26.6 69 21.5 L62.5 41.5 H8.5 Q4 36.5 2 29.5 Z" />
      <path className="ill-rim" d="M2 29.5 Q30 33.2 59 28 Q65 26.6 69 21.5" fill="none" strokeWidth=".8" />
      <path className="ill-box-acc" d="M13 31.2 V20 H29 V31.6 Z" />
      <rect className="ill-win" x="16" y="22.4" width="4" height="2.6" />
      <rect className="ill-win" x="22.5" y="22.4" width="4" height="2.6" />
      <g className="fb-lantern">
        <path className="ill-mast" d="M33 16 V20.5" strokeWidth=".5" />
        <g className="refl-g"><circle cx="33" cy="22" r="11" fill={`url(#${glow})`} className="fb-glow" /></g>
        <rect className="ill-win" x="31.8" y="20.6" width="2.4" height="3" rx=".6" />
      </g>
      <circle className="nav-light nl-green" cx="40" cy="3.6" r="1.3" fill={SIDE.green} />
      <circle className="nav-light nl-white" cx="40" cy="8" r="1.2" fill={WHITE} />
    </svg>
  )
}
FishingBoat.meta = { w: 70, h: 44, wl: 38, stern: 4, bow: 68, lights: [[40, 3.6, SIDE.green], [40, 8, WHITE], [33, 22, '#E3B565']] }

ContainerShip.meta = { w: 600, h: 112, wl: 97, stern: 22, bow: 590, funnel: [50, 29], lights: [[566, 35, WHITE], [94, 7, WHITE], [125, 31, 'side']] }

// ---------------------------------------------------------------- International Code of Signals flags
// Real flag designs, drawn on a 30 × 20 field (hoist on the left). Swallow-tail for "A".
const FLAG = { Y: '#F6C343', B: '#1D5FB8', R: '#D8343B', W: '#F4F1E8', K: '#14171C' }
const FLAG_ART = {
  A: <><path d="M0 0 H15 V20 H0 Z" fill={FLAG.W} /><path d="M15 0 H30 L22 10 L30 20 H15 Z" fill={FLAG.B} /></>,
  C: <><rect width="30" height="20" fill={FLAG.B} /><rect y="4" width="30" height="12" fill={FLAG.W} /><rect y="8" width="30" height="4" fill={FLAG.R} /></>,
  G: <>{[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={i * 5} width="5" height="20" fill={i % 2 ? FLAG.B : FLAG.Y} />)}</>,
  H: <><rect width="15" height="20" fill={FLAG.W} /><rect x="15" width="15" height="20" fill={FLAG.R} /></>,
  I: <><rect width="30" height="20" fill={FLAG.Y} /><circle cx="15" cy="10" r="5.4" fill={FLAG.K} /></>,
  L: <><rect width="30" height="20" fill={FLAG.Y} /><rect x="15" width="15" height="10" fill={FLAG.K} /><rect y="10" width="15" height="10" fill={FLAG.K} /></>,
  N: <>{Array.from({ length: 16 }, (_, i) => {
    const r = Math.floor(i / 4); const c = i % 4
    return <rect key={i} x={c * 7.5} y={r * 5} width="7.5" height="5" fill={(r + c) % 2 ? FLAG.W : FLAG.B} />
  })}</>,
  O: <><rect width="30" height="20" fill={FLAG.Y} /><path d="M0 0 H30 V20 Z" fill={FLAG.R} /></>,
}
const FLAG_NAMES = { L: 'Lima', O: 'Oscar', G: 'Golf', I: 'India', C: 'Charlie', H: 'Hotel', A: 'Alfa', N: 'November' }

/**
 * A dress line of International Code of Signals flags that spells a word, hanging in a gentle
 * catenary with each flag swinging a little out of phase. Hover reveals the letters.
 */
export function SignalBunting({ word = 'LOGICHAIN', className = '' }) {
  const letters = word.split('')
  const n = letters.length
  return (
    <div className={`bunting ${className}`} role="img" aria-label={`Signal flags spell ${word}`} tabIndex={0}>
      <svg className="bunting-line" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 1 Q50 15 100 1" fill="none" style={{ stroke: 'var(--text-4)' }} strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      {letters.map((ch, i) => {
        const t = (i + 1) / (n + 1)
        // sits on the quadratic rope drawn above: y = 1 + 14·t·(1−t) in a 10-unit-high box
        return (
          <span key={i} className="bunting-flag" title={`${ch} — ${FLAG_NAMES[ch] || ''}`}
            style={{ left: `${t * 100}%`, top: `calc(${((1 + 14 * t * (1 - t)) / 10).toFixed(3)} * var(--bunting-h))`, '--d': `${(i * -0.53).toFixed(2)}s`, '--tilt': `${((0.5 - t) * 9).toFixed(1)}deg` }}>
            <svg viewBox="0 0 30 20" width="20" height="13.3">{FLAG_ART[ch]}{ch !== 'A' && <rect width="30" height="20" fill="none" stroke="rgba(0,0,0,.25)" strokeWidth=".8" />}</svg>
            <i className="bunting-letter">{ch}</i>
          </span>
        )
      })}
      <span className="bunting-tip">Signal flags spell <b>{word}</b></span>
    </div>
  )
}

/** Top-down sleek hull glyph used for Leaflet vessel markers (points "up" = north). */
export function vesselMarkerSvg(color, size, stroke = '#FFFFFF') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 40" width="${size * 0.6}" height="${size}">`
    + `<path d="M12 1.5 C16.6 8 18 13.5 18 19.5 V33 Q18 37.5 14 37.5 H10 Q6 37.5 6 33 V19.5 C6 13.5 7.4 8 12 1.5 Z" fill="${color}" stroke="${stroke}" stroke-width="1.6"/>`
    + '<path d="M12 8 V27" stroke="rgba(0,0,0,.28)" stroke-width="1.3" stroke-linecap="round"/>'
    + '<rect x="8.6" y="29" width="6.8" height="4.4" rx="1.2" fill="rgba(0,0,0,.35)"/>'
    + '</svg>'
}

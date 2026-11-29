/**
 * Maritime line-art & silhouette illustrations for the deep-sea theme.
 * Everything is inline SVG + CSS keyframes (see styles.css "Illustrations") — no image downloads.
 */
import { useId } from 'react'

export const PALETTE = {
  abyss: '#030B14', deep: '#061A2B', cyan: '#22D3EE', aqua: '#2DD4BF', sky: '#38BDF8',
  violet: '#A78BFA', coral: '#FB7185', amber: '#FBBF24', emerald: '#34D399', text: '#E2EEF7', muted: '#8AA4B8',
}

/** Unique, CSS-safe id for SVG <defs> (React's useId contains colons). */
function useSvgId(prefix) {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
}

// ---------------------------------------------------------------- brand mark
/**
 * LogiChain monogram: two interlocking chain links that double as a container stack,
 * riding a raked hull line above a single wave. Line-art, cyan → teal gradient.
 */
export function ShipLogo({ size = 40, className = '' }) {
  const g = useSvgId('lc-g')
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={`logo-mark ${className}`} aria-hidden="true" fill="none">
      <defs>
        <linearGradient id={g} x1="6" y1="8" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#67E8F9" />
          <stop offset=".55" stopColor="#22D3EE" />
          <stop offset="1" stopColor="#2DD4BF" />
        </linearGradient>
      </defs>
      <g stroke={`url(#${g})`} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {/* chain links / container stack */}
        <rect x="11.5" y="11" width="15" height="8.5" rx="4.25" />
        <rect x="21.5" y="15.5" width="15" height="8.5" rx="4.25" />
        {/* hull with raked bow */}
        <path d="M6.5 28.5 H41.5 L36.2 35.5 H12.6 Q9 33.6 6.5 28.5 Z" />
        {/* wave */}
        <path d="M8 41 q3.5 -2.6 7 0 t7 0 t7 0 t7 0 t4 -1" opacity=".75" />
      </g>
    </svg>
  )
}

/** Mark + wordmark lockup ("LogiChain" + lighter "AI" + tracked MARITIME). */
export function BrandLockup({ size = 36, className = '' }) {
  return (
    <div className={`lockup ${className}`}>
      <ShipLogo size={size} />
      <div className="lockup-text">
        <div className="lockup-name">LogiChain<span>AI</span></div>
        <div className="lockup-sub">Maritime</div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- container ship silhouette
// Deterministic stack heights so the profile looks natural but never changes between renders.
const STACKS = [3, 4, 4, 3, 4, 4, 2, 4, 3, 4, 4, 3, 4, 3, 2]

/**
 * Side-view container ship silhouette (bow to the right) with a soft rim light and
 * navigation lights as seen from abeam: forward (low) + aft (high) white masthead lights and ONE
 * sidelight at the bridge wing — green when we see her starboard side (heading right), red when
 * she's mirrored to head left (port side towards us). Sternlights aren't visible from abeam.
 */
export function ContainerShip({ className = '', style, lights = true, sidelight = 'green', ...rest }) {
  const hull = useSvgId('cs-hull')
  const stack = useSvgId('cs-stack')
  const side = sidelight === 'red' ? '#FB7185' : '#34D399'
  return (
    <svg viewBox="0 0 600 112" className={className} style={style} aria-hidden="true" {...rest}>
      <defs>
        <linearGradient id={hull} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0B2236" />
          <stop offset="1" stopColor="#020912" />
        </linearGradient>
        <linearGradient id={stack} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0E2A40" />
          <stop offset="1" stopColor="#06141F" />
        </linearGradient>
      </defs>

      {/* container stacks */}
      <g fill={`url(#${stack})`} stroke="rgba(125,211,252,.16)" strokeWidth=".8">
        {STACKS.map((tiers, i) => {
          const x = 134 + i * 27
          return Array.from({ length: tiers }, (_, t) => (
            <rect key={`${i}-${t}`} x={x} y={68 - (t + 1) * 9.5} width="25" height="9" rx=".6" />
          ))
        })}
      </g>

      {/* superstructure + funnel */}
      <path d="M62 68 V36 H68 V24 H120 V36 H126 V68 Z" fill={`url(#${hull})`} stroke="rgba(125,211,252,.22)" strokeWidth=".8" />
      <path d="M38 68 L42 30 H58 V68 Z" fill={`url(#${hull})`} stroke="rgba(125,211,252,.18)" strokeWidth=".8" />
      <path d="M94 24 V8 M86 13 H102" stroke="rgba(125,211,252,.35)" strokeWidth="1" />
      {/* bow mast */}
      <path d="M566 64 V36" stroke="rgba(125,211,252,.35)" strokeWidth="1" />

      {/* hull */}
      <path d="M16 68 H548 Q572 66 592 58 L570 102 H44 Q30 94 22 80 Z" fill={`url(#${hull})`} />
      {/* rim light along the deck & bow */}
      <path d="M16 68 H548 Q572 66 592 58" fill="none" stroke="rgba(103,232,249,.55)" strokeWidth="1" />
      <path d="M592 58 L570 102" fill="none" stroke="rgba(103,232,249,.18)" strokeWidth="1" />
      {/* boot-topping line */}
      <path d="M40 94 H574" stroke="rgba(251,113,133,.22)" strokeWidth="1.2" />

      {lights && (
        <g>
          {/* bridge windows */}
          {[72, 80, 88, 96, 104, 112].map((x) => <rect key={x} x={x} y="27.5" width="5" height="2.2" rx=".5" fill="#FDE68A" opacity=".75" />)}
          {[76, 92, 108].map((x) => <rect key={x} x={x} y="44" width="4" height="2" rx=".5" fill="#FDE68A" opacity=".35" />)}
          <circle className="nav-light nl-white" cx="566" cy="35" r="2.1" fill="#F8FAFC" />
          <circle className="nav-light nl-white nl-slow" cx="94" cy="7" r="1.8" fill="#F8FAFC" />
          <circle className={`nav-light ${sidelight === 'red' ? 'nl-red' : 'nl-green'}`} cx="125" cy="31" r="2" fill={side} />
        </g>
      )}
    </svg>
  )
}

// ---------------------------------------------------------------- lighthouse
/** Slim lighthouse silhouette on a headland, with a slow soft beam sweep. */
export function Lighthouse({ className = '', style }) {
  const beam = useSvgId('lh-beam')
  const glow = useSvgId('lh-glow')
  return (
    <svg viewBox="0 0 160 260" className={className} style={style} aria-hidden="true" overflow="visible">
      <defs>
        <linearGradient id={beam} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#E0F7FF" stopOpacity=".55" />
          <stop offset=".35" stopColor="#A5F3FC" stopOpacity=".18" />
          <stop offset="1" stopColor="#A5F3FC" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#FEF3C7" stopOpacity=".95" />
          <stop offset=".4" stopColor="#A5F3FC" stopOpacity=".35" />
          <stop offset="1" stopColor="#A5F3FC" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="ill-beam">
        <path d="M80 62 L900 -40 L900 150 Z" fill={`url(#${beam})`} />
      </g>
      <circle cx="80" cy="62" r="26" fill={`url(#${glow})`} className="ill-lamp" />
      {/* tower */}
      <path d="M68 210 L72 84 H88 L92 210 Z" fill="#06121E" stroke="rgba(125,211,252,.22)" strokeWidth=".8" />
      <path d="M70.5 150 H89.5 M71.6 118 H88.4" stroke="rgba(125,211,252,.12)" strokeWidth="1" />
      <rect x="66" y="78" width="28" height="6" rx="1" fill="#06121E" stroke="rgba(125,211,252,.25)" strokeWidth=".8" />
      <rect x="72" y="56" width="16" height="22" rx="1.5" fill="#0B2236" stroke="rgba(165,243,252,.45)" strokeWidth=".8" />
      <rect x="75" y="60" width="10" height="14" rx="1" fill="#FEF3C7" opacity=".85" />
      <path d="M70 56 L80 44 L90 56 Z" fill="#06121E" stroke="rgba(125,211,252,.3)" strokeWidth=".8" />
      {/* headland */}
      <path d="M-20 262 Q4 220 40 214 Q62 204 96 208 Q132 204 160 228 L170 262 Z" fill="#030A12" stroke="rgba(125,211,252,.12)" strokeWidth=".8" />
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
    x: r() * 1000, y: r() * 420, rad: r() < 0.12 ? 1.25 : 0.4 + r() * 0.55, o: 0.25 + r() * 0.6, tw: i % 7 === 0,
  }))
})()

/** Faint star field (preserveAspectRatio slice so it fills any container). */
export function Stars({ className = '', style }) {
  return (
    <svg viewBox="0 0 1000 420" preserveAspectRatio="xMidYMid slice" className={className} style={style} aria-hidden="true">
      {STAR_FIELD.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.rad} fill="#E0F2FE" opacity={s.o} className={s.tw ? 'star-tw' : undefined}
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
 *  - color: fill colour (omit for a pure line)
 *  - stroke: optional crest line colour (line-art waves)
 */
export function WaveLayer({
  color, stroke, strokeWidth = 1.2, height = 80, amp = 14, wl = 360, speed = 24, reverse = false, className = '', style,
}) {
  return (
    <div className={`wave-layer ${className}`} style={{ height, ...style }} aria-hidden="true">
      <svg viewBox="0 0 2880 100" preserveAspectRatio="none"
        style={{ animationDuration: `${speed}s`, animationDirection: reverse ? 'reverse' : 'normal' }}>
        {color && <path d={wavePath(2880, amp, wl, 30, 100)} fill={color} />}
        {stroke && <path d={wavePath(2880, amp, wl, 30, 100, false)} fill="none" stroke={stroke} strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" />}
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
          <svg viewBox="0 0 46 22" className="sl-ship">
            <path d="M2 13.5 H38 Q42 13.2 45 11 L41.5 19 H6 Q3.4 17 2 13.5 Z" fill="#0B2236" stroke="#67E8F9" strokeWidth="1.1" strokeLinejoin="round" />
            <path d="M6.5 13.5 V7.2 H8.6 V4.6 H15.4 V7.2 H16.6 V13.5" fill="#0B2236" stroke="#67E8F9" strokeWidth="1" strokeLinejoin="round" />
            <path d="M19 13.5 V9.6 H24.6 V13.5 M25.4 13.5 V8.4 H31 V13.5 M31.8 13.5 V10.4 H36.4 V13.5" fill="none" stroke="#2DD4BF" strokeWidth=".9" />
            <path d="M11.8 4.6 V1.2" stroke="#67E8F9" strokeWidth=".9" />
          </svg>
          <span className="sl-foam" />
        </span>
      </span>
    </span>
  )
}

// ---------------------------------------------------------------- scene vessels (side view, bow right)
const SIL = '#06131F'
const RIM = 'rgba(125,211,252,.24)'

/** Long low crude tanker: aft accommodation, catwalk, forward mast. 400 × 60, waterline y = 52. */
export function TankerShip({ sidelight = 'green', ...rest }) {
  const side = sidelight === 'red' ? '#FB7185' : '#34D399'
  return (
    <svg viewBox="0 0 400 60" aria-hidden="true" {...rest}>
      <path d="M6 40 H372 Q388 39 398 33 L387 58 H22 Q12 51 6 40 Z" fill={SIL} />
      <path d="M6 40 H372 Q388 39 398 33" fill="none" stroke="rgba(103,232,249,.45)" strokeWidth=".9" />
      <path d="M70 37.6 H358" stroke={RIM} strokeWidth="1.1" />
      <path d="M90 37.6 V35.4 M130 37.6 V35.4 M170 37.6 V35.4 M210 37.6 V35.4 M250 37.6 V35.4 M290 37.6 V35.4 M330 37.6 V35.4" stroke={RIM} strokeWidth=".8" />
      <rect x="196" y="33" width="10" height="5" fill={SIL} stroke={RIM} strokeWidth=".6" />
      <path d="M18 40 V20 H24 V12.5 H58 V20 H63 V40 Z" fill={SIL} stroke={RIM} strokeWidth=".7" />
      <path d="M26 12.5 L28.2 3.5 H37.6 L38.6 12.5 Z" fill={SIL} stroke={RIM} strokeWidth=".7" />
      <path d="M45 12.5 V2 M40.5 5 H49.5 M372 39 V17.5" stroke="rgba(125,211,252,.35)" strokeWidth=".8" />
      {[29, 34, 39, 44, 49, 54].map((x) => <rect key={x} x={x} y="14.6" width="3" height="1.4" fill="#FDE68A" opacity=".7" />)}
      {[30, 40, 50].map((x) => <rect key={x} x={x} y="25" width="2.6" height="1.3" fill="#FDE68A" opacity=".35" />)}
      <circle className="nav-light nl-white" cx="372" cy="16.8" r="1.5" fill="#F8FAFC" />
      <circle className="nav-light nl-white" cx="45" cy="1.6" r="1.4" fill="#F8FAFC" />
      <circle className={`nav-light ${sidelight === 'red' ? 'nl-red' : 'nl-green'}`} cx="62" cy="19.4" r="1.5" fill={side} />
    </svg>
  )
}
TankerShip.meta = { w: 400, h: 60, wl: 52, stern: 8, bow: 396, funnel: [33, 3], lights: [[372, 16.8, '#F8FAFC'], [45, 1.6, '#F8FAFC'], [62, 19.4, 'side']] }

/** Harbour tug: big fendered bow, tall wheelhouse, one masthead light + sidelight. 90 × 40, waterline 34. */
export function TugBoat({ sidelight = 'green', ...rest }) {
  const side = sidelight === 'red' ? '#FB7185' : '#34D399'
  return (
    <svg viewBox="0 0 90 40" aria-hidden="true" {...rest}>
      <path d="M4 26 H70 Q82 25.4 88 20.5 L82.5 38 H10 Q5.6 33 4 26 Z" fill={SIL} />
      <path d="M4 26 H70 Q82 25.4 88 20.5" fill="none" stroke="rgba(103,232,249,.5)" strokeWidth=".9" />
      <path d="M84 22.6 Q87.5 26 85.4 31" fill="none" stroke="#02070E" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M6 29.5 H80" stroke="rgba(2,7,14,.9)" strokeWidth="2.2" />
      <path d="M30 26 V14 H55 V26 Z M34 14 V8.5 H50 V14" fill={SIL} stroke={RIM} strokeWidth=".7" />
      <path d="M19.5 26 L21.6 13.4 H27.6 L28.6 26 Z" fill={SIL} stroke={RIM} strokeWidth=".7" />
      <path d="M44 8.5 V1.5" stroke="rgba(125,211,252,.4)" strokeWidth=".8" />
      {[35.5, 40, 44.5, 49].map((x) => <rect key={x} x={x} y="10.4" width="2.6" height="1.6" fill="#FDE68A" opacity=".8" />)}
      <circle className="nav-light nl-white" cx="44" cy="1.6" r="1.3" fill="#F8FAFC" />
      <circle className={`nav-light ${sidelight === 'red' ? 'nl-red' : 'nl-green'}`} cx="54" cy="12.2" r="1.25" fill={side} />
    </svg>
  )
}
TugBoat.meta = { w: 90, h: 40, wl: 34, stern: 6, bow: 86, funnel: [24, 13], lights: [[44, 1.6, '#F8FAFC'], [54, 12.2, 'side']] }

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
          <stop offset="0" stopColor="#FDE68A" stopOpacity=".95" />
          <stop offset=".3" stopColor="#FBBF24" stopOpacity=".38" />
          <stop offset="1" stopColor="#FBBF24" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M40 31 V5 M40 8.5 L62 27.5 M40 6.5 L9 29" stroke="rgba(125,211,252,.32)" strokeWidth=".7" />
      <path d="M2 29.5 Q30 33.2 59 28 Q65 26.6 69 21.5 L62.5 41.5 H8.5 Q4 36.5 2 29.5 Z" fill={SIL} />
      <path d="M2 29.5 Q30 33.2 59 28 Q65 26.6 69 21.5" fill="none" stroke="rgba(103,232,249,.45)" strokeWidth=".8" />
      <path d="M13 31 V20 H29 V31.4" fill={SIL} stroke={RIM} strokeWidth=".7" />
      <rect x="16" y="22.4" width="4" height="2.6" fill="#FDE68A" opacity=".75" />
      <rect x="22.5" y="22.4" width="4" height="2.6" fill="#FDE68A" opacity=".55" />
      <g className="fb-lantern">
        <path d="M33 16 V20.5" stroke="rgba(125,211,252,.4)" strokeWidth=".5" />
        <circle cx="33" cy="22" r="12" fill={`url(#${glow})`} className="fb-glow" />
        <rect x="31.8" y="20.6" width="2.4" height="3" rx=".6" fill="#FEF3C7" />
      </g>
      <circle className="nav-light nl-green" cx="40" cy="3.6" r="1.3" fill="#34D399" />
      <circle className="nav-light nl-white" cx="40" cy="8" r="1.2" fill="#F8FAFC" />
    </svg>
  )
}
FishingBoat.meta = { w: 70, h: 44, wl: 38, stern: 4, bow: 68, lights: [[40, 3.6, '#34D399'], [40, 8, '#F8FAFC'], [33, 22, '#FBBF24']] }

ContainerShip.meta = { w: 600, h: 112, wl: 97, stern: 22, bow: 590, funnel: [50, 29], lights: [[566, 35, '#F8FAFC'], [94, 7, '#F8FAFC'], [125, 31, 'side']] }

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
        <path d="M0 1 Q50 15 100 1" fill="none" stroke="rgba(203,213,225,.45)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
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
export function vesselMarkerSvg(color, size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 40" width="${size * 0.6}" height="${size}">`
    + `<path d="M12 1.5 C16.6 8 18 13.5 18 19.5 V33 Q18 37.5 14 37.5 H10 Q6 37.5 6 33 V19.5 C6 13.5 7.4 8 12 1.5 Z" fill="${color}" fill-opacity=".92" stroke="rgba(240,253,255,.9)" stroke-width="1.3"/>`
    + '<path d="M12 8 V27" stroke="rgba(3,11,20,.45)" stroke-width="1.3" stroke-linecap="round"/>'
    + '<rect x="8.6" y="29" width="6.8" height="4.4" rx="1.2" fill="rgba(3,11,20,.6)"/>'
    + '</svg>'
}

/**
 * Hand-drawn inline SVG illustrations for the nautical theme.
 * Everything is vector + CSS keyframes (see styles.css "Illustrations") — no image downloads.
 */

export const PALETTE = {
  ink: '#22314d', navy: '#1d3557', coral: '#ff7a6b', coralDk: '#e0584a', sand: '#f6e7c8',
  white: '#fffdf8', sun: '#ffd166', teal: '#2a9d8f', sky: '#8ecae6', blue: '#219ebc',
  orange: '#fb8500', yellow: '#ffb703', green: '#90be6d', lilac: '#b8a1e3',
}
const C = PALETTE

/** Cute porthole eyes + smile + blush. */
function Face({ x, y, s = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle cx="-7" cy="0" r="3.6" fill={C.ink} />
      <circle cx="-6" cy="-1.3" r="1.25" fill="#fff" />
      <circle cx="7" cy="0" r="3.6" fill={C.ink} />
      <circle cx="8" cy="-1.3" r="1.25" fill="#fff" />
      <path d="M-3.5 5 Q0 8.8 3.5 5" stroke={C.ink} strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <ellipse cx="-12.5" cy="5" rx="3.2" ry="1.8" fill="#ff9aa2" opacity=".85" />
      <ellipse cx="12.5" cy="5" rx="3.2" ry="1.8" fill="#ff9aa2" opacity=".85" />
    </g>
  )
}

function Smoke({ x, y }) {
  return (
    <g className="ill-smoke">
      <circle cx={x} cy={y} r="6" fill="#fff" opacity=".95" />
      <circle cx={x + 10} cy={y - 10} r="8" fill="#fff" opacity=".75" />
      <circle cx={x + 24} cy={y - 16} r="5.5" fill="#fff" opacity=".55" />
    </g>
  )
}

const BOX_COLORS = [C.yellow, C.blue, C.coral, C.teal, C.orange, C.sky, C.green, C.lilac]
const BOXES = [
  ...[30, 56, 82, 108, 134].map((x) => [x, 70]),
  ...[43, 69, 95, 121].map((x) => [x, 54]),
  ...[56, 82, 108].map((x) => [x, 38]),
]

/** Cartoon container ship with a stack of colourful boxes. */
export function ContainerShip({ className = '', style, hull = C.coral, seed = 0 }) {
  return (
    <svg viewBox="0 0 240 134" className={className} style={style} aria-hidden="true">
      <Smoke x={188} y={20} />
      <rect x="179" y="26" width="16" height="26" rx="3" fill={C.navy} />
      <rect x="179" y="32" width="16" height="5" fill={C.yellow} />
      <rect x="164" y="50" width="42" height="38" rx="7" fill={C.white} stroke="#e6dac6" strokeWidth="1.5" />
      <rect x="169" y="56" width="32" height="10" rx="3.5" fill={C.navy} />
      <path d="M177 57v8M185 57v8M193 57v8" stroke="#3d5a80" strokeWidth="1.4" />
      <rect x="169" y="71" width="32" height="5" rx="2.5" fill="#ece3d2" />
      {BOXES.map(([x, y], i) => (
        <g key={i}>
          <rect x={x} y={y} width="24" height="16" rx="2.5" fill={BOX_COLORS[(i + seed) % BOX_COLORS.length]} stroke="rgba(0,0,0,.14)" />
          <path d={`M${x + 6} ${y + 3}v10M${x + 12} ${y + 3}v10M${x + 18} ${y + 3}v10`} stroke="rgba(255,255,255,.4)" strokeWidth="1.5" />
        </g>
      ))}
      <path d="M6 87 H234 Q230 110 214 128 H30 Q22 128 18 120 Z" fill={hull} />
      <path d="M12 106 H228 Q224 118 214 128 H30 Q22 128 18 120 Z" fill="rgba(0,0,0,.13)" />
      <rect x="4" y="85" width="232" height="5" rx="2.5" fill={C.white} />
      <Face x={196} y={101} />
    </svg>
  )
}

/** Chubby yellow tugboat with tyre fenders. */
export function Tugboat({ className = '', style }) {
  return (
    <svg viewBox="0 0 150 108" className={className} style={style} aria-hidden="true">
      <Smoke x={90} y={14} />
      <rect x="82" y="16" width="15" height="24" rx="3" fill={C.coral} />
      <rect x="82" y="22" width="15" height="5" fill={C.white} />
      <rect x="40" y="30" width="68" height="9" rx="4.5" fill={C.navy} />
      <rect x="45" y="37" width="58" height="34" rx="8" fill={C.white} stroke="#e6dac6" strokeWidth="1.5" />
      {[60, 75, 90].map((x) => (
        <g key={x}><circle cx={x} cy="52" r="5.5" fill={C.sky} stroke={C.navy} strokeWidth="2" /><circle cx={x - 1.5} cy="50.5" r="1.4" fill="#fff" /></g>
      ))}
      <path d="M6 70 H144 Q140 96 118 102 H32 Q12 98 6 70 Z" fill={C.yellow} />
      <path d="M10 88 H140 Q134 99 118 102 H32 Q16 99 10 88 Z" fill="rgba(0,0,0,.12)" />
      <rect x="4" y="68" width="142" height="5" rx="2.5" fill={C.white} />
      {[24, 42, 60].map((x) => <circle key={x} cx={x} cy="83" r="5.5" fill="#3b3f4a" stroke="#23262e" strokeWidth="2" />)}
      <Face x={110} y={84} s={0.9} />
    </svg>
  )
}

/** Little sailboat. */
export function Sailboat({ className = '', style, hull = C.teal, sail = C.sun }) {
  return (
    <svg viewBox="0 0 110 118" className={className} style={style} aria-hidden="true">
      <rect x="52" y="8" width="3.5" height="78" rx="1.5" fill="#8d6e63" />
      <path d="M55 7 L71 11.5 L55 16 Z" fill={C.coral} />
      <path d="M58 14 Q84 46 100 80 L58 80 Z" fill={C.white} stroke="#eadfcc" strokeWidth="1.5" />
      <path d="M50 20 Q30 50 14 80 L50 80 Z" fill={sail} />
      <path d="M6 84 H104 Q96 106 80 108 H28 Q14 106 6 84 Z" fill={hull} />
      <rect x="4" y="82" width="102" height="4.5" rx="2.25" fill={C.white} />
      <Face x={62} y={95} s={0.72} />
    </svg>
  )
}

/** Striped lighthouse on a rock, with a sweeping beam. */
export function Lighthouse({ className = '', style }) {
  return (
    <svg viewBox="0 0 120 220" className={className} style={style} aria-hidden="true" overflow="visible">
      <defs>
        <linearGradient id="lh-beam" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#fff6c7" stopOpacity=".95" />
          <stop offset="1" stopColor="#fff6c7" stopOpacity="0" />
        </linearGradient>
        <clipPath id="lh-tower"><path d="M42 190 L48 72 H72 L78 190 Z" /></clipPath>
      </defs>
      <g className="ill-beam"><path d="M60 50 L-230 8 L-230 96 Z" fill="url(#lh-beam)" /></g>
      <path d="M42 190 L48 72 H72 L78 190 Z" fill={C.white} />
      <g clipPath="url(#lh-tower)" fill={C.coral}>
        <rect x="30" y="92" width="60" height="18" />
        <rect x="30" y="130" width="60" height="18" />
        <rect x="30" y="168" width="60" height="18" />
      </g>
      <circle cx="60" cy="121" r="4" fill={C.navy} />
      <rect x="54" y="168" width="12" height="22" rx="6" fill={C.navy} />
      <rect x="40" y="65" width="40" height="8" rx="3" fill={C.navy} />
      <rect x="48" y="38" width="24" height="28" rx="3" className="ill-lamp" fill="#ffe8a3" stroke={C.navy} strokeWidth="2.5" />
      <path d="M56 39v26M64 39v26" stroke={C.navy} strokeWidth="1.6" />
      <path d="M44 40 L60 20 L76 40 Z" fill={C.coral} />
      <circle cx="60" cy="18" r="3.2" fill={C.navy} />
      <path d="M0 222 Q8 188 36 190 Q58 176 84 190 Q112 186 120 222 Z" fill="#7d8597" />
      <path d="M14 200 Q30 190 44 196" stroke="#9aa3b5" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export function Gull({ className = '', style }) {
  return (
    <svg viewBox="0 0 40 16" className={`ill-gull ${className}`} style={style} aria-hidden="true">
      <path d="M2 12 Q10 1 20 11 Q30 1 38 12" stroke={C.ink} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Cloud({ className = '', style }) {
  return (
    <svg viewBox="0 0 120 64" className={className} style={style} aria-hidden="true">
      <g fill="#fff">
        <circle cx="34" cy="38" r="18" />
        <circle cx="60" cy="28" r="24" />
        <circle cx="88" cy="36" r="18" />
        <rect x="16" y="38" width="90" height="20" rx="10" />
      </g>
    </svg>
  )
}

export function Sun({ className = '', style }) {
  const rays = Array.from({ length: 12 }, (_, i) => i * 30)
  return (
    <svg viewBox="0 0 120 120" className={className} style={style} aria-hidden="true">
      <g className="ill-rays" stroke={C.sun} strokeWidth="5" strokeLinecap="round">
        {rays.map((a) => <line key={a} x1="60" y1="8" x2="60" y2="20" transform={`rotate(${a} 60 60)`} />)}
      </g>
      <circle cx="60" cy="60" r="31" fill={C.sun} />
      <path d="M47 57 q4 -5 8 0 M65 57 q4 -5 8 0" stroke={C.ink} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M53 67 q7 6 14 0" stroke={C.ink} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <ellipse cx="43" cy="66" rx="4.5" ry="2.6" fill="#ff9aa2" opacity=".8" />
      <ellipse cx="77" cy="66" rx="4.5" ry="2.6" fill="#ff9aa2" opacity=".8" />
    </svg>
  )
}

function wavePath(width, amp, wl, base, h) {
  let d = `M0 ${base}`
  for (let x = 0; x < width; x += wl) {
    d += ` Q${x + wl / 4} ${base - amp} ${x + wl / 2} ${base} T${x + wl} ${base}`
  }
  return `${d} V${h} H0 Z`
}

/**
 * One scrolling wave band. The SVG is 200% wide and contains two identical periods,
 * so translating it by -50% loops seamlessly (wavelength must divide 1440).
 */
export function WaveLayer({ color, height = 80, amp = 14, wl = 360, speed = 24, reverse = false, className = '', style }) {
  return (
    <div className={`wave-layer ${className}`} style={{ height, ...style }} aria-hidden="true">
      <svg viewBox="0 0 2880 100" preserveAspectRatio="none"
        style={{ animationDuration: `${speed}s`, animationDirection: reverse ? 'reverse' : 'normal' }}>
        <path d={wavePath(2880, amp, wl, 30, 100)} fill={color} />
      </svg>
    </div>
  )
}

/** Small ship mark for the logo / favicon-style spots. */
export function ShipLogo({ size = 40 }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="url(#logo-g)" />
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#38bdf8" /><stop offset="1" stopColor="#14b8a6" />
        </linearGradient>
      </defs>
      <rect x="12" y="17" width="8" height="6" rx="1.2" fill={C.yellow} />
      <rect x="21" y="17" width="8" height="6" rx="1.2" fill={C.coral} />
      <rect x="16.5" y="11" width="8" height="6" rx="1.2" fill="#fff" />
      <rect x="31" y="13" width="6" height="10" rx="1.5" fill="#fff" />
      <path d="M7 24 H41 Q39 32 33 35 H15 Q10 33 7 24 Z" fill="#fff" />
      <path d="M6 38 q3 -2.5 6 0 t6 0 t6 0 t6 0 t6 0 t6 0" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".85" />
    </svg>
  )
}

/** Bobbing ship used by loading states. */
export function BobbingShip({ size = 64 }) {
  return (
    <span className="bobbing-ship" style={{ width: size }}>
      <ContainerShip className="ill-bob" style={{ width: size, display: 'block' }} />
      <svg viewBox="0 0 120 12" className="bobbing-ship-wave" aria-hidden="true">
        <path d="M0 6 q7.5 -5 15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0" stroke="#7cc7ea" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  )
}

/** Top-down ship silhouette used for Leaflet vessel markers (points "up" = north). */
export function vesselMarkerSvg(color, size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 40" width="${size * 0.6}" height="${size}">`
    + `<path d="M12 1 C18 8 20 14 20 20 V35 Q20 39 16 39 H8 Q4 39 4 35 V20 C4 14 6 8 12 1 Z" fill="${color}" stroke="#fff" stroke-width="2.2"/>`
    + '<rect x="8" y="14" width="8" height="5" rx="1" fill="#fff" opacity=".9"/>'
    + '<rect x="8" y="21" width="8" height="5" rx="1" fill="#fff" opacity=".7"/>'
    + `<rect x="7.5" y="29" width="9" height="6" rx="2" fill="${PALETTE.navy}"/>`
    + '</svg>'
}

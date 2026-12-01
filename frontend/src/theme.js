/**
 * Appearance engine: light / dark / system scheme + a user-chosen accent colour.
 *
 * Neutral palettes live in styles.css (`:root` = light, `:root[data-theme="dark"]` = dark).
 * The accent scale is derived here from ONE colour with simple HSL math, tuned per scheme so
 * that button labels and accent-coloured text always clear WCAG AA (≥ 4.5:1):
 *   - light: saturation capped, lightness lowered until white text on it reads ≥ 4.5:1
 *   - dark:  saturation capped (no neon), lightness raised until it reads ≥ 4.5:1 on the dark card
 *            and dark ink text on it reads ≥ 4.5:1 too
 * The derived values are written as CSS custom properties on <html>, and cached in localStorage so
 * the tiny inline script in index.html can apply them before first paint (no flash).
 */

export const STORAGE_KEY = 'lc-appearance'
export const DEFAULT_ACCENT = '#0F8B8D'
export const DEFAULT_MODE = 'system'
export const DEFAULT_GINGHAM = '#255CB0'
export const DEFAULT_SHIPS = true
export const MODES_ALLOWED = ['light', 'dark', 'system', 'gingham']

/** Gingham theme: a light scheme on a woven check page background, in any colour. */
export const GINGHAM_PRESETS = [
  { id: 'royal', name: 'Royal blue', hex: '#255CB0' },
  { id: 'navy', name: 'Navy', hex: '#1F3A68' },
  { id: 'sky', name: 'Sky blue', hex: '#4A90D9' },
  { id: 'teal', name: 'Teal', hex: '#0F8B8D' },
  { id: 'green', name: 'Green', hex: '#2E7D4F' },
  { id: 'red', name: 'Red', hex: '#C62F2F' },
  { id: 'pink', name: 'Pink', hex: '#D6558A' },
  { id: 'black', name: 'Black', hex: '#2B2B2B' },
]

export const PRESETS = [
  { id: 'teal', name: 'Teal', hex: '#0F8B8D' },
  { id: 'turquoise', name: 'Turquoise', hex: '#14A3A0' },
  { id: 'ocean', name: 'Ocean blue', hex: '#1F6FB2' },
  { id: 'navy', name: 'Navy', hex: '#2B4C7E' },
  { id: 'seagreen', name: 'Sea green', hex: '#2E8B57' },
  { id: 'coral', name: 'Coral', hex: '#E2664F' },
  { id: 'sand', name: 'Sand', hex: '#C8963E' },
  { id: 'plum', name: 'Plum', hex: '#8B4F80' },
]

// Surfaces the accent must read against (keep in sync with styles.css).
const LIGHT_BG = '#F7F7F4'
const DARK_SURFACE = '#151D20'
const DARK_INK = '#0B1214'

// ---------------------------------------------------------------- colour math
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

export function normalizeHex(hex) {
  let h = String(hex || '').trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('')
  return /^[0-9a-f]{6}$/i.test(h) ? `#${h.toUpperCase()}` : null
}

function hexToRgb(hex) {
  const h = normalizeHex(hex).slice(1)
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
}
function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`
}
function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b); const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return [h * 60, s, l]
}
function hslToRgb([h, s, l]) {
  const k = (n) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0), f(8), f(4)]
}
const hsl = (h, s, l) => rgbToHex(hslToRgb([h, clamp(s), clamp(l)]))

function luminance(hex) {
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = hexToRgb(hex).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
const rgba = (hex, a) => {
  const [r, g, b] = hexToRgb(hex).map((v) => Math.round(v * 255))
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

// ---------------------------------------------------------------- accent scale
/** Accent custom properties for one scheme, derived from a single colour. */
export function deriveAccent(input, scheme) {
  const base = normalizeHex(input) || DEFAULT_ACCENT
  const [h, s0, l0] = rgbToHsl(hexToRgb(base))

  if (scheme === 'dark') {
    const s = Math.min(s0, 0.52)
    let l = Math.max(l0, 0.45)
    while (l < 0.9 && (contrast(hsl(h, s, l), DARK_SURFACE) < 5 || contrast(hsl(h, s, l), DARK_INK) < 4.6)) l += 0.01
    const accent = hsl(h, s, l)
    return {
      '--accent': accent,
      '--accent-hover': hsl(h, s, Math.min(0.94, l + 0.05)),
      '--accent-text': accent,
      '--accent-contrast': DARK_INK,
      '--accent-soft': rgba(accent, 0.13),
      '--accent-line': rgba(accent, 0.34),
      '--accent-ring': rgba(accent, 0.5),
    }
  }

  const s = Math.min(s0, 0.8)
  let l = Math.min(l0, 0.6)
  while (l > 0.12 && contrast(hsl(h, s, l), '#FFFFFF') < 4.6) l -= 0.01
  let lt = l
  while (lt > 0.1 && contrast(hsl(h, s, lt), LIGHT_BG) < 4.7) lt -= 0.01
  const accent = hsl(h, s, l)
  return {
    '--accent': accent,
    '--accent-hover': hsl(h, s, Math.max(0.08, l - 0.07)),
    '--accent-text': hsl(h, s, lt),
    '--accent-contrast': '#FFFFFF',
    '--accent-soft': rgba(accent, 0.09),
    '--accent-line': rgba(accent, 0.3),
    '--accent-ring': rgba(accent, 0.38),
  }
}

// ---------------------------------------------------------------- persistence + apply
export function systemScheme() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}
export const resolveScheme = (mode, sysDark) =>
  (mode === 'system' ? (sysDark ? 'dark' : 'light') : mode === 'gingham' ? 'light' : mode)
/** In the Gingham theme the accent follows the gingham colour so buttons and checks match. */
export const effectiveAccent = ({ mode, accent, gingham }) => (mode === 'gingham' ? gingham : accent)

export function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return {
      mode: MODES_ALLOWED.includes(p.mode) ? p.mode : DEFAULT_MODE,
      accent: normalizeHex(p.accent) || DEFAULT_ACCENT,
      gingham: normalizeHex(p.gingham) || DEFAULT_GINGHAM,
      ships: p.ships !== false, // older saved prefs have no flag: ship animations default ON
    }
  } catch {
    return { mode: DEFAULT_MODE, accent: DEFAULT_ACCENT, gingham: DEFAULT_GINGHAM, ships: DEFAULT_SHIPS }
  }
}

/** Persist prefs; the default (System + Teal + ships on) is stored as "nothing" so it keeps following the defaults. */
export function savePrefs(prefs) {
  const { mode, accent, gingham, ships = DEFAULT_SHIPS } = prefs
  try {
    if (isDefaultPrefs(prefs)) { localStorage.removeItem(STORAGE_KEY); return }
    const a = effectiveAccent(prefs)
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      mode, accent, gingham, ships,
      vars: { light: deriveAccent(a, 'light'), dark: deriveAccent(a, 'dark') },
      pattern: mode === 'gingham' ? ginghamVars(gingham) : null,
    }))
  } catch { /* storage unavailable: preference lasts for this session only */ }
}

export const isDefaultPrefs = ({ mode, accent, gingham, ships = DEFAULT_SHIPS }) =>
  mode === DEFAULT_MODE && accent === DEFAULT_ACCENT && gingham === DEFAULT_GINGHAM && ships === DEFAULT_SHIPS

/** Page-pattern variables for the Gingham theme, derived from one colour. */
export function ginghamVars(input) {
  const base = normalizeHex(input) || DEFAULT_GINGHAM
  const [h, s, l] = rgbToHsl(hexToRgb(base))
  return {
    '--gingham': base,
    '--gingham-stripe': rgba(base, 0.55),
    '--gingham-deep': hsl(h, Math.min(s, 0.7), Math.min(l, 0.2)),
  }
}

export function applyTheme(scheme, accent, gingham = null) {
  const d = document.documentElement
  if (gingham) {
    d.setAttribute('data-pattern', 'gingham')
    Object.entries(ginghamVars(gingham)).forEach(([k, v]) => d.style.setProperty(k, v))
  } else {
    d.removeAttribute('data-pattern')
  }
  d.setAttribute('data-theme', scheme)
  d.style.colorScheme = scheme
  const vars = deriveAccent(accent, scheme)
  Object.entries(vars).forEach(([k, v]) => d.style.setProperty(k, v))
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', scheme === 'dark' ? '#0E1416' : '#F7F7F4')
}

/** Resolved colours for SVG/canvas consumers (Recharts, Leaflet) that can't use var(). */
const TOKEN_VARS = {
  bg: '--bg', surface: '--surface', surface2: '--surface-2', surface3: '--surface-3',
  line: '--line', line2: '--line-2', text: '--text', text2: '--text-2', text3: '--text-3', text4: '--text-4',
  accent: '--accent', accentText: '--accent-text', accentSoft: '--accent-soft',
  danger: '--danger', warn: '--warn', success: '--success', info: '--info', violet: '--violet',
  grid: '--chart-grid', mapWake: '--map-wake', markerStroke: '--marker-stroke', shadow3: '--shadow-3',
}
export function readTokens(scheme) {
  const cs = getComputedStyle(document.documentElement)
  const out = { scheme }
  Object.entries(TOKEN_VARS).forEach(([k, v]) => { out[k] = cs.getPropertyValue(v).trim() })
  return out
}

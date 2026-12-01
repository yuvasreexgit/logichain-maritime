import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
  applyTheme, DEFAULT_ACCENT, DEFAULT_GINGHAM, DEFAULT_MODE, effectiveAccent, loadPrefs, normalizeHex, readTokens,
  resolveScheme, savePrefs,
} from './theme'

const ThemeCtx = createContext(null)

/**
 * Appearance state for the whole app: mode (light | dark | system), the resolved scheme, the accent
 * colour, and `tokens` — the resolved colours for SVG/canvas consumers (charts, maps).
 * "System" follows prefers-color-scheme live.
 */
export function ThemeProvider({ children }) {
  const [prefs, setPrefs] = useState(loadPrefs)
  const [sysDark, setSysDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false)
  const scheme = resolveScheme(prefs.mode, sysDark)
  const accent = effectiveAccent(prefs)
  const gingham = prefs.mode === 'gingham' ? prefs.gingham : null

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return undefined
    const on = (e) => setSysDark(e.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])

  const [tokens, setTokens] = useState(() => { applyTheme(scheme, accent, gingham); return readTokens(scheme) })
  useLayoutEffect(() => {
    applyTheme(scheme, accent, gingham)
    setTokens(readTokens(scheme))
  }, [scheme, accent, gingham])
  useEffect(() => { savePrefs(prefs) }, [prefs])

  const setMode = useCallback((mode) => setPrefs((p) => ({ ...p, mode })), [])
  const setAccent = useCallback((hex) => { const h = normalizeHex(hex); if (h) setPrefs((p) => ({ ...p, accent: h })) }, [])
  const setGingham = useCallback((hex) => { const h = normalizeHex(hex); if (h) setPrefs((p) => ({ ...p, gingham: h })) }, [])
  const reset = useCallback(() => setPrefs({ mode: DEFAULT_MODE, accent: DEFAULT_ACCENT, gingham: DEFAULT_GINGHAM }), [])

  const value = useMemo(() => ({
    mode: prefs.mode, scheme, accent: prefs.accent, gingham: prefs.gingham, tokens, setMode, setAccent, setGingham, reset,
    isDefault: prefs.mode === DEFAULT_MODE && prefs.accent === DEFAULT_ACCENT && prefs.gingham === DEFAULT_GINGHAM,
  }), [prefs, scheme, tokens, setMode, setAccent, setGingham, reset])

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeCtx)
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>')
  return ctx
}

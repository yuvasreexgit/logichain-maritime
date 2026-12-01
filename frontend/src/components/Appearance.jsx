import { useEffect, useId, useRef, useState } from 'react'
import { Palette, Sun, Moon, Monitor, Check, RotateCcw, Grid3x3 } from 'lucide-react'
import { useTheme } from '../ThemeContext'
import { PRESETS, GINGHAM_PRESETS } from '../theme'

const MODES = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
  { id: 'gingham', label: 'Gingham', icon: Grid3x3 },
]

/**
 * "Appearance" button + popover: Light / Dark / System, accent swatches, a custom colour picker
 * and reset. Closes on Escape or a click outside, and hands focus back to the button.
 */
export default function AppearanceMenu({ className = '', align = 'right' }) {
  const { mode, setMode, accent, setAccent, gingham, setGingham, ships, setShips, reset, isDefault } = useTheme()
  const isGingham = mode === 'gingham'
  // In the Gingham theme the swatches pick the check colour (the accent follows it); otherwise the accent.
  const presets = isGingham ? GINGHAM_PRESETS : PRESETS
  const current = isGingham ? gingham : accent
  const pick = isGingham ? setGingham : setAccent
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const btn = useRef(null)
  const panel = useRef(null)
  const id = useId()
  const isPreset = (mode === 'gingham' ? GINGHAM_PRESETS : PRESETS).some((p) => p.hex === (mode === 'gingham' ? gingham : accent))

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    const first = panel.current?.querySelector('[aria-checked="true"], button')
    first?.focus({ preventScroll: true })
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  // arrow keys move between options of a radiogroup
  const arrows = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    const items = [...e.currentTarget.querySelectorAll('[role="radio"]')]
    const i = items.indexOf(document.activeElement)
    if (i < 0) return
    e.preventDefault()
    const next = items[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length]
    next.focus()
    next.click()
  }

  return (
    <div className={`appearance ${className}`} ref={wrap}>
      <button ref={btn} type="button" className="icon-btn appearance-btn" aria-haspopup="dialog" aria-expanded={open}
        aria-controls={`${id}-panel`} title="Appearance" aria-label="Appearance" onClick={() => setOpen((o) => !o)}>
        <Palette size={17} strokeWidth={1.8} />
      </button>
      {open && (
        <div ref={panel} id={`${id}-panel`} className={`appearance-panel align-${align}`} role="dialog" aria-label="Appearance">
          <div className="ap-title">Appearance</div>

          <div className="ap-label" id={`${id}-mode`}>Theme</div>
          <div className="segmented" role="radiogroup" aria-labelledby={`${id}-mode`} onKeyDown={arrows}>
            {MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} tabIndex={mode === m.id ? 0 : -1}
                className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)}>
                <m.icon size={14} strokeWidth={1.8} />{m.label}
              </button>
            ))}
          </div>

          <div className="ap-label" id={`${id}-accent`}>{isGingham ? 'Gingham colour' : 'Accent colour'}</div>
          <div className="swatches" role="radiogroup" aria-labelledby={`${id}-accent`} onKeyDown={arrows}>
            {presets.map((p, i) => {
              const on = p.hex === current
              return (
                <button key={p.id} type="button" role="radio" aria-checked={on} tabIndex={on || (!isPreset && i === 0) ? 0 : -1}
                  className={`swatch${on ? ' on' : ''}${isGingham ? ' check' : ''}`} style={{ '--sw': p.hex }} title={p.name} aria-label={p.name}
                  onClick={() => pick(p.hex)}>
                  {on && <Check size={13} strokeWidth={2.6} />}
                </button>
              )
            })}
          </div>

          <label className="ap-custom">
            <span className={`swatch custom${!isPreset ? ' on' : ''}${isGingham ? ' check' : ''}`} style={{ '--sw': current }} aria-hidden="true">
              {!isPreset && <Check size={13} strokeWidth={2.6} />}
            </span>
            <span className="ap-custom-text">Custom colour <span className="mono">{current}</span></span>
            <input type="color" value={current.toLowerCase()} onChange={(e) => pick(e.target.value)}
              aria-label={isGingham ? 'Custom gingham colour' : 'Custom accent colour'} />
          </label>

          <button type="button" role="switch" aria-checked={ships} className="ap-switch" onClick={() => setShips(!ships)}>
            <span className="ap-switch-text">
              <b>Ship animations</b>
              <span>Voyage route, sea of ships, custody chain motion</span>
            </span>
            <span className={`ap-toggle${ships ? ' on' : ''}`} aria-hidden="true"><i /></span>
          </button>

          <button type="button" className="btn btn-ghost btn-sm btn-block ap-reset" onClick={reset} disabled={isDefault}>
            <RotateCcw size={13} /> Reset to default
          </button>
        </div>
      )}
    </div>
  )
}

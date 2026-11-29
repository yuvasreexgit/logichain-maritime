import { useEffect, useId, useRef, useState } from 'react'
import { Palette, Sun, Moon, Monitor, Check, RotateCcw } from 'lucide-react'
import { useTheme } from '../ThemeContext'
import { PRESETS } from '../theme'

const MODES = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
]

/**
 * "Appearance" button + popover: Light / Dark / System, accent swatches, a custom colour picker
 * and reset. Closes on Escape or a click outside, and hands focus back to the button.
 */
export default function AppearanceMenu({ className = '', align = 'right' }) {
  const { mode, setMode, accent, setAccent, reset, isDefault } = useTheme()
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const btn = useRef(null)
  const panel = useRef(null)
  const id = useId()
  const isPreset = PRESETS.some((p) => p.hex === accent)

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

          <div className="ap-label" id={`${id}-accent`}>Accent colour</div>
          <div className="swatches" role="radiogroup" aria-labelledby={`${id}-accent`} onKeyDown={arrows}>
            {PRESETS.map((p) => {
              const on = p.hex === accent
              return (
                <button key={p.id} type="button" role="radio" aria-checked={on} tabIndex={on || (!isPreset && p.id === 'teal') ? 0 : -1}
                  className={`swatch${on ? ' on' : ''}`} style={{ '--sw': p.hex }} title={p.name} aria-label={p.name}
                  onClick={() => setAccent(p.hex)}>
                  {on && <Check size={13} strokeWidth={2.6} />}
                </button>
              )
            })}
          </div>

          <label className="ap-custom">
            <span className={`swatch custom${!isPreset ? ' on' : ''}`} style={{ '--sw': accent }} aria-hidden="true">
              {!isPreset && <Check size={13} strokeWidth={2.6} />}
            </span>
            <span className="ap-custom-text">Custom colour <span className="mono">{accent}</span></span>
            <input type="color" value={accent.toLowerCase()} onChange={(e) => setAccent(e.target.value)} aria-label="Custom accent colour" />
          </label>

          <button type="button" className="btn btn-ghost btn-sm btn-block ap-reset" onClick={reset} disabled={isDefault}>
            <RotateCcw size={13} /> Reset to default
          </button>
        </div>
      )}
    </div>
  )
}

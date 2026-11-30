import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Eye, EyeOff, Info, ArrowLeft } from 'lucide-react'
import api from '../api'
import { useAuth } from '../auth'
import { ErrorBanner } from '../components/ui'
import { ShipLogo, BrandLockup, SignalBunting } from '../components/Ships'
import SeaScene from '../components/SeaScene'
import AppearanceMenu from '../components/Appearance'
import { useFetch, fmt } from '../utils'

const DEMO = [
  { username: 'admin', role: 'Admin', org: 'LogiChain Ops' },
  { username: 'shipper', role: 'Shipper', org: 'Konkan Exports Ltd' },
  { username: 'carrier', role: 'Carrier', org: 'Oceanic Lines' },
  { username: 'port', role: 'Port', org: 'Western Gateway Terminals' },
  { username: 'consignee', role: 'Consignee', org: 'Maasvlakte Imports BV' },
]
const DEMO_PASSWORD = 'logichain123'
const ROLES = [
  { value: 'shipper', label: 'Shipper / exporter' },
  { value: 'carrier', label: 'Carrier / shipping line' },
  { value: 'port', label: 'Port / terminal' },
  { value: 'consignee', label: 'Consignee / importer' },
]

const NOTES = {
  google: <>Google sign-in isn't configured on this server yet — set <code>GOOGLE_CLIENT_ID</code> (see README).</>,
  soon: <>Coming soon — use email or Google.</>,
  reset: <>Ask your LogiChain administrator to reset it.</>,
}

// ---------------------------------------------------------------- Google Identity Services
let gsiPromise = null
function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://accounts.google.com/gsi/client'
      s.async = true
      s.defer = true
      s.onload = () => resolve(window.google)
      s.onerror = () => { gsiPromise = null; reject(new Error('Could not load Google sign-in')) }
      document.head.appendChild(s)
    })
  }
  return gsiPromise
}

// ---------------------------------------------------------------- brand icons
function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  )
}
function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path fill="#fff" d="M15.4 7.6h-1.7c-.7 0-1 .4-1 1.1v1.6h2.7l-.4 2.7h-2.3V24h-2.9V13H7.9v-2.7h1.9V8.4c0-2.1 1.2-3.3 3.2-3.3.9 0 1.9.2 1.9.2z" />
    </svg>
  )
}
function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path className="apple-path" fill="#111" d="M16.4 1.4c0 1.1-.4 2.2-1.1 3-.8.9-2 1.5-3 1.4-.1-1.1.4-2.2 1.1-3 .8-.8 2.1-1.4 3-1.4zM20.5 17.1c-.5 1.3-.8 1.8-1.5 3-1 1.6-2.4 3.5-4.1 3.5-1.5 0-1.9-1-4-1s-2.5 1-4 1c-1.7 0-3-1.8-4-3.3C.1 15.9-.3 10.9 1.5 8.2c1.2-1.9 3.2-3 5-3 1.9 0 3 1 4.6 1 1.5 0 2.4-1 4.5-1 1.6 0 3.3.9 4.6 2.4-4 2.2-3.4 7.9.3 9.5z" />
    </svg>
  )
}

function Note({ children }) {
  if (!children) return null
  return <div className="auth-note" role="status"><Info size={15} /><div>{children}</div></div>
}

function FloatField({ id, label, type = 'text', value, onChange, autoComplete, required = true, minLength, right, autoFocus }) {
  return (
    <div className={`float-field${right ? ' has-right' : ''}`}>
      <input
        id={id} className="float-input" type={type} value={value} placeholder=" "
        onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required={required}
        minLength={minLength} autoFocus={autoFocus}
      />
      <label htmlFor={id}>{label}</label>
      {right}
    </div>
  )
}

/** Brand statement + live network figures (falls back gracefully if the API is down). */
function AuthHero() {
  const { data: k } = useFetch('/dashboard/kpis')
  const stats = k ? [
    { n: fmt(k.active_vessels), l: 'Vessels tracked' },
    { n: fmt(k.ebls_issued), l: 'eBLs on-chain' },
    { n: fmt(k.teu_in_transit), l: 'TEU in transit' },
  ] : null
  return (
    <section className="auth-hero">
      <BrandLockup size={40} />
      <div className="auth-eyebrow">Ocean freight command</div>
      <h2 className="auth-statement">Every voyage, <em>predicted.</em><br />Every bill of lading, <em>provable.</em></h2>
      <p className="auth-lede">
        Live fleet intelligence, AI delay forecasting and blockchain-anchored eBLs —
        one calm control room for the world&apos;s sea lanes.
      </p>
      {stats && (
        <>
          <div className="auth-stats">
            {stats.map((s) => <div key={s.l} className="auth-stat"><div className="n">{s.n}</div><div className="l">{s.l}</div></div>)}
          </div>
          <div className="auth-live"><span className="live-dot" /> Live from the network</div>
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- page
export default function Login() {
  const { login, register, loginWithGoogle } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next') || '/'
  const [mode, setMode] = useState(params.get('mode') === 'signup' ? 'signup' : 'signin')
  const [form, setForm] = useState({ identifier: '', password: '', full_name: '', organisation: '', role: 'shipper', email: '' })
  const [showPw, setShowPw] = useState(false)
  const [note, setNote] = useState(null) // { where: 'social' | 'reset', key }
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [providers, setProviders] = useState(null)
  const [gsiReady, setGsiReady] = useState(false)
  const googleSlot = useRef(null)
  const googleHandler = useRef(null)
  const continueRef = useRef(null)

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const signup = mode === 'signup'
  const googleClientId = providers?.google ? (providers.google_client_id || import.meta.env.VITE_GOOGLE_CLIENT_ID) : null

  function done() {
    navigate(next.startsWith('/login') ? '/' : next, { replace: true })
  }

  async function run(fn) {
    setBusy(true); setError(null); setNote(null)
    try { await fn(); done() } catch (e) { setError(e) } finally { setBusy(false) }
  }

  googleHandler.current = (credential) => run(() => loginWithGoogle(credential))

  useEffect(() => {
    let alive = true
    api.get('/auth/providers')
      .then((r) => { if (alive) setProviders(r.data) })
      .catch(() => { if (alive) setProviders({ google: false, facebook: false, apple: false }) })
    return () => { alive = false }
  }, [])

  // Load Google Identity Services only when the server says Google sign-in is enabled.
  useEffect(() => {
    if (!googleClientId) return
    let alive = true
    loadGsi().then((g) => {
      if (!alive) return
      g.accounts.id.initialize({
        client_id: googleClientId,
        callback: (resp) => googleHandler.current?.(resp.credential),
        ux_mode: 'popup',
      })
      setGsiReady(true)
    }).catch((e) => alive && setError(e))
    return () => { alive = false }
  }, [googleClientId])

  // Render Google's official button into our slot (re-rendered when the mode/text changes).
  useEffect(() => {
    if (!gsiReady || !googleSlot.current) return
    const el = googleSlot.current
    el.innerHTML = ''
    window.google.accounts.id.renderButton(el, {
      type: 'standard', theme: 'filled_black', size: 'large', shape: 'rectangular', logo_alignment: 'left',
      text: signup ? 'signup_with' : 'continue_with', width: Math.min(400, el.offsetWidth || 356),
    })
  }, [gsiReady, signup])

  function submit(e) {
    e.preventDefault()
    if (signup) {
      run(() => register({
        full_name: form.full_name.trim(), organisation: form.organisation.trim(), role: form.role,
        email: form.email.trim(), password: form.password,
      }))
    } else {
      run(() => login(form.identifier, form.password))
    }
  }

  function switchMode(m) {
    setMode(m); setError(null); setNote(null); setShowPw(false)
  }

  function fillDemo(d) {
    switchMode('signin')
    setForm((f) => ({ ...f, identifier: d.username, password: DEMO_PASSWORD }))
    // move focus to Continue so Enter signs straight in (the button only exists once the
    // sign-in form has rendered, hence the deferred focus)
    setTimeout(() => continueRef.current?.focus({ preventScroll: true }), 0)
  }

  const eye = (
    <button type="button" className="eye-btn" onClick={() => setShowPw((s) => !s)}
      aria-label={showPw ? 'Hide password' : 'Show password'} title={showPw ? 'Hide password' : 'Show password'}>
      {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  )

  return (
    <div className="auth-page">
      <SeaScene />
      <div className="auth-corner"><AppearanceMenu /></div>

      <div className="auth-wrap">
        <AuthHero />
        <div className="auth-side">
        <div className="auth-card">
          <SignalBunting word="LOGICHAIN" className="auth-bunting" />
          <div className="auth-brand">
            <ShipLogo size={34} />
            <div>
              <div className="auth-brand-name">LogiChain</div>
              <div className="auth-brand-sub">Maritime</div>
            </div>
          </div>

          <h1 className="auth-title">{signup ? 'Create your account' : 'Welcome back'}</h1>
          <p className="auth-sub">
            {signup
              ? 'Join the network to issue eBLs, log custody events and transfer title.'
              : 'Sign in to manage shipments, custody events and eBL title.'}
          </p>

          <div className="social-stack">
            {gsiReady
              ? <div className="google-slot" ref={googleSlot} />
              : (
                <button type="button" className="social-btn" disabled={busy}
                  onClick={() => setNote({ where: 'social', key: providers?.google ? null : 'google' })}>
                  <span className="social-ico"><GoogleIcon /></span>Continue with Google
                </button>
              )}
            <button type="button" className="social-btn" onClick={() => setNote({ where: 'social', key: 'soon' })}>
              <span className="social-ico"><FacebookIcon /></span>Continue with Facebook
            </button>
            <button type="button" className="social-btn" onClick={() => setNote({ where: 'social', key: 'soon' })}>
              <span className="social-ico"><AppleIcon /></span>Continue with Apple
            </button>
          </div>
          {note?.where === 'social' && <Note>{NOTES[note.key]}</Note>}

          <div className="or-divider"><span>OR</span></div>

          <ErrorBanner error={error} />

          <form className="auth-form" onSubmit={submit}>
            {signup ? (
              <>
                <FloatField id="su-name" label="Full name" value={form.full_name} onChange={set('full_name')} autoComplete="name" />
                <FloatField id="su-org" label="Organisation" value={form.organisation} onChange={set('organisation')} autoComplete="organization" />
                <div className="float-field">
                  <select id="su-role" className="float-input float-select" value={form.role} onChange={(e) => set('role')(e.target.value)}>
                    {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  <label htmlFor="su-role" className="floated">Role</label>
                </div>
                <FloatField id="su-email" label="Email" type="email" value={form.email} onChange={set('email')} autoComplete="email" />
                <FloatField id="su-pw" label="Password (min 8 characters)" type={showPw ? 'text' : 'password'} value={form.password}
                  onChange={set('password')} autoComplete="new-password" minLength={8} right={eye} />
              </>
            ) : (
              <>
                <FloatField id="si-id" label="Email or username" value={form.identifier} onChange={set('identifier')} autoComplete="username" />
                <FloatField id="si-pw" label="Password" type={showPw ? 'text' : 'password'} value={form.password}
                  onChange={set('password')} autoComplete="current-password" right={eye} />
                <div>
                  <button type="button" className="link-btn" onClick={() => setNote({ where: 'reset', key: 'reset' })}>Reset password</button>
                  {note?.where === 'reset' && <Note>{NOTES.reset}</Note>}
                </div>
              </>
            )}
            <button className="btn-continue" disabled={busy} ref={continueRef}>
              {busy && <span className="spinner spinner-light" />} Continue
            </button>
          </form>

          <div className="auth-switch">
            {signup
              ? <>Already have an account? <button type="button" className="link-btn" onClick={() => switchMode('signin')}>Sign in</button></>
              : <>New to LogiChain? <button type="button" className="link-btn" onClick={() => switchMode('signup')}>Create account</button></>}
          </div>
        </div>

        <div className="demo-row">
          <div className="demo-row-label">
            <b>Demo accounts</b> <span>· click to fill · password <code>{DEMO_PASSWORD}</code></span>
          </div>
          <div className="demo-chips">
            {DEMO.map((d) => (
              <button key={d.username} type="button" className="demo-chip" disabled={busy}
                title={`${d.role} — ${d.org}`} onClick={() => fillDemo(d)}>
                <span className="avatar">{d.username.slice(0, 2)}</span>{d.username}
              </button>
            ))}
          </div>
        </div>

        <Link to="/" className="guest-link"><ArrowLeft size={14} /> Browse the dashboard as a guest</Link>
        </div>
      </div>
    </div>
  )
}

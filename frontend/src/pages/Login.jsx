import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Anchor, Brain, Route, Blocks, LineChart, LogIn, ArrowLeft } from 'lucide-react'
import { useAuth } from '../auth'
import { ErrorBanner } from '../components/ui'

const DEMO = [
  { username: 'admin', role: 'Admin', org: 'LogiChain Ops' },
  { username: 'shipper', role: 'Shipper', org: 'Tata Exports Ltd' },
  { username: 'carrier', role: 'Carrier', org: 'Oceanic Lines' },
  { username: 'port', role: 'Port', org: 'JNPT Terminal Authority' },
  { username: 'consignee', role: 'Consignee', org: 'Rotterdam Imports BV' },
]
const DEMO_PASSWORD = 'logichain123'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next') || '/'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function doLogin(u, p) {
    setBusy(true); setError(null)
    try {
      await login(u, p)
      navigate(next.startsWith('/login') ? '/' : next, { replace: true })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-art">
        <div className="row" style={{ gap: 12 }}>
          <div className="brand-logo"><Anchor size={22} /></div>
          <div>
            <div className="brand-name">LogiChain AI</div>
            <div className="brand-sub">Maritime Edition</div>
          </div>
        </div>
        <div>
          <h2>Intelligent ocean supply chains — predicted, optimised, and verifiable.</h2>
          <p className="mt">
            From exporter to port, vessel to consignee: AI forecasts delays and container demand,
            optimisation engines plan efficient voyages, and a blockchain secures every electronic Bill of Lading.
          </p>
          <div className="login-feats mt">
            <div className="login-feat"><Brain size={18} /> ETA & delay prediction (XGBoost)</div>
            <div className="login-feat"><Route size={18} /> Voyage & port-rotation optimisation</div>
            <div className="login-feat"><Blocks size={18} /> eBL title transfer on Ethereum</div>
            <div className="login-feat"><LineChart size={18} /> TEU demand forecasting</div>
          </div>
        </div>
        <div className="small" style={{ color: '#6c84a6' }}>Final-year engineering project · LogiChain AI</div>
        <svg className="waves" viewBox="0 0 1200 200" preserveAspectRatio="none" height="160" width="100%">
          <path d="M0 120 Q150 80 300 120 T600 120 T900 120 T1200 120 V200 H0Z" fill="#2dd4bf" />
          <path d="M0 150 Q150 110 300 150 T600 150 T900 150 T1200 150 V200 H0Z" fill="#0ea5e9" />
        </svg>
      </div>

      <div className="login-form-wrap">
        <div className="login-card">
          <Link to="/" className="small row" style={{ gap: 4, marginBottom: 22 }}><ArrowLeft size={14} /> Back to dashboard</Link>
          <h1>Sign in</h1>
          <p className="muted" style={{ marginTop: 0, marginBottom: 22 }}>Sign in to create shipments, record custody events and transfer eBL title.</p>
          <ErrorBanner error={error} />
          <form className="form" onSubmit={(e) => { e.preventDefault(); doLogin(username, password) }}>
            <div className="field">
              <label>Username</label>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
            </div>
            <div className="field">
              <label>Password</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>
              {busy ? <span className="spinner" /> : <LogIn size={16} />} Sign in
            </button>
          </form>

          <div className="mt" style={{ marginTop: 28 }}>
            <div className="label" style={{ marginBottom: 10 }}>Demo accounts <span className="faint">— one click (password {DEMO_PASSWORD})</span></div>
            <div className="demo-users">
              {DEMO.map((d) => (
                <button key={d.username} type="button" className="demo-user" disabled={busy} onClick={() => { setUsername(d.username); setPassword(DEMO_PASSWORD); doLogin(d.username, DEMO_PASSWORD) }}>
                  <div className="avatar">{d.username.slice(0, 2)}</div>
                  <div><b>{d.role}</b><span>{d.org}</span></div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Ship, FileText, Clock, Route, TrendingUp, Boxes, Blocks, LogOut, LogIn,
} from 'lucide-react'
import { useAuth } from '../auth'
import { ShipLogo, WaveLayer } from './Ships'
import { useFetch, fmt } from '../utils'

/** Live ledger status pill (read-only poll of the public chain status endpoint). */
function LedgerPill() {
  const { data, error } = useFetch('/blockchain/status', { interval: 30000 })
  if (!data && !error) return null
  if (error && !data) return <span className="live-pill coral" title="Ledger unreachable"><span className="live-dot" /><span className="hide-sm">Ledger offline</span></span>
  const eth = data.mode === 'ethereum'
  return (
    <span className={`live-pill ${eth && data.connected !== false ? '' : 'amber'}`} title={data.network || ''}>
      <span className="live-dot" />
      <span className="hide-sm">{eth ? 'Ethereum' : 'Simulated ledger'}</span>
      {data.block_number != null && <b className="hide-md">#{fmt(data.block_number)}</b>}
    </span>
  )
}

const NAV = [
  { section: 'Overview' },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, tone: 'sky' },
  { to: '/fleet', label: 'Fleet Tracking', icon: Ship, tone: 'teal' },
  { to: '/shipments', label: 'Shipments (eBL)', icon: FileText, tone: 'coral' },
  { section: 'AI & Optimization' },
  { to: '/predict', label: 'Delay Predictor', icon: Clock, tone: 'sun' },
  { to: '/routes', label: 'Route Optimizer', icon: Route, tone: 'teal' },
  { to: '/forecast', label: 'Demand Forecast', icon: TrendingUp, tone: 'sky' },
  { to: '/inventory', label: 'Inventory', icon: Boxes, tone: 'sun' },
  { section: 'Trust Layer' },
  { to: '/ledger', label: 'Blockchain Ledger', icon: Blocks, tone: 'lilac' },
]

const TITLES = {
  '/': 'Operations Dashboard', '/fleet': 'Fleet Tracking', '/shipments': 'Shipments & Electronic Bills of Lading',
  '/predict': 'AI Delay & ETA Predictor', '/routes': 'Voyage Route Optimizer', '/forecast': 'Container Demand Forecast',
  '/inventory': 'Container Inventory', '/ledger': 'Blockchain Ledger',
}

export default function Layout() {
  const { user, logout } = useAuth()
  const loc = useLocation()
  const navigate = useNavigate()
  const base = '/' + (loc.pathname.split('/')[1] || '')
  const title = TITLES[base] || 'LogiChain AI'

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo"><ShipLogo size={38} /></div>
          <div className="brand-text">
            <div className="brand-name">LogiChain<span>AI</span></div>
            <div className="brand-sub">Maritime</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((n, i) =>
            n.section
              ? <div key={i} className="nav-section">{n.section}</div>
              : (
                <NavLink key={n.to} to={n.to} end={n.end} title={n.label}>
                  <span className={`nav-ico tone-${n.tone}`}><n.icon size={18} strokeWidth={1.6} /></span><span>{n.label}</span>
                </NavLink>
              )
          )}
        </nav>
        <div className="sidebar-sea" aria-hidden="true">
          <WaveLayer stroke="rgba(34,211,238,.28)" height={40} amp={10} wl={480} speed={60} style={{ bottom: 10 }} />
          <WaveLayer stroke="rgba(45,212,191,.18)" height={30} amp={8} wl={360} speed={44} reverse />
          {/* a little coaster working up and down the coast; she slows, swings round (foreshortening
              through bow-on) and shows the other sidelight on the way back */}
          <div className="sb-ship">
            <div className="sb-ship-turn">
              <span className="sb-wake" />
              <div className="sb-ship-bob">
                <svg viewBox="0 0 46 22" width="30" height="14.3">
                  <path d="M2 13.5 H38 Q42 13.2 45 11 L41.5 19 H6 Q3.4 17 2 13.5 Z" fill="#0B2236" stroke="rgba(103,232,249,.85)" strokeWidth="1.1" strokeLinejoin="round" />
                  <path d="M6.5 13.5 V7.2 H8.6 V4.6 H15.4 V7.2 H16.6 V13.5" fill="#0B2236" stroke="rgba(103,232,249,.8)" strokeWidth="1" strokeLinejoin="round" />
                  <path d="M19 13.5 V9.6 H24.6 V13.5 M25.4 13.5 V8.4 H31 V13.5 M31.8 13.5 V10.4 H36.4 V13.5" fill="none" stroke="rgba(45,212,191,.8)" strokeWidth=".9" />
                  <path d="M11.8 4.6 V1.4" stroke="rgba(103,232,249,.8)" strokeWidth=".9" />
                  <circle cx="11.8" cy="1.4" r="1.1" fill="#F8FAFC" />
                  <circle className="sb-green" cx="16.4" cy="6.2" r="1.1" fill="#34D399" />
                  <circle className="sb-red" cx="16.4" cy="6.2" r="1.1" fill="#FB7185" />
                </svg>
              </div>
            </div>
          </div>
        </div>
        <div className="sidebar-foot">AI · Blockchain · Analytics<br />for ocean freight</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">
            <span className="crumb-root">LogiChain</span><span className="crumb-sep">/</span><b>{title}</b>
          </div>
          <div className="topbar-right">
            <LedgerPill />
            {user ? (
              <>
                <div className="user-chip">
                  <div className="avatar">{(user.username || '?').slice(0, 2)}</div>
                  <div className="user-meta">
                    <b>{user.organisation || user.username}</b>
                    <span>{user.role} · {user.username}</span>
                  </div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => { logout(); navigate('/') }}>
                  <LogOut size={15} /> <span className="hide-sm">Logout</span>
                </button>
              </>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={() => navigate(`/login?next=${encodeURIComponent(loc.pathname)}`)}>
                <LogIn size={15} /> Sign in
              </button>
            )}
          </div>
        </header>
        <main className="content"><Outlet /></main>
      </div>
    </div>
  )
}

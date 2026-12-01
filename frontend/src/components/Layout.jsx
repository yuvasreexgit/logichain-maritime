import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Ship, FileText, Clock, Route, TrendingUp, Boxes, Blocks, FileBarChart, LogOut, LogIn,
} from 'lucide-react'
import { useAuth } from '../auth'
import { ShipLogo, WaveLayer, MiniShip } from './Ships'
import AppearanceMenu from './Appearance'
import VoyageScroll from './VoyageScroll'
import SeaOfShips from './SeaOfShips'
import { useTheme } from '../ThemeContext'
import NotificationBell from './NotificationBell'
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
  { to: '/reports', label: 'Reports', icon: FileBarChart, tone: 'sky' },
]

const TITLES = {
  '/': 'Operations Dashboard', '/fleet': 'Fleet Tracking', '/shipments': 'Shipments & Electronic Bills of Lading',
  '/predict': 'AI Delay & ETA Predictor', '/routes': 'Voyage Route Optimizer', '/forecast': 'Container Demand Forecast',
  '/inventory': 'Container Inventory', '/ledger': 'Blockchain Ledger', '/reports': 'Reports',
}

export default function Layout() {
  const { user, logout } = useAuth()
  const loc = useLocation()
  const navigate = useNavigate()
  const base = '/' + (loc.pathname.split('/')[1] || '')
  const title = TITLES[base] || 'LogiChain AI'
  const { ships } = useTheme()

  return (
    <div className={`app${ships ? ' ships-on' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo"><ShipLogo size={34} /></div>
          <div className="brand-text">
            <div className="brand-name">LogiChain</div>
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
          <WaveLayer stroke="var(--line-2)" height={40} amp={10} wl={480} speed={60} style={{ bottom: 10 }} />
          <WaveLayer stroke="var(--line)" height={30} amp={8} wl={360} speed={44} reverse />
          {/* a little coaster working up and down the coast; she slows, swings round (foreshortening
              through bow-on) and shows the other sidelight on the way back */}
          <div className="sb-ship">
            <div className="sb-ship-turn">
              <span className="sb-wake" />
              <div className="sb-ship-bob">
                <MiniShip width="30" height="14.3">
                  <circle className="sb-green" cx="16.4" cy="6.2" r="1.1" fill="#3E9E6E" />
                  <circle className="sb-red" cx="16.4" cy="6.2" r="1.1" fill="#D0604F" />
                </MiniShip>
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
            {user && <NotificationBell username={user.username} />}
            <AppearanceMenu />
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
        {ships && <SeaOfShips />}
        <main className="content"><Outlet /></main>
        {ships && <VoyageScroll />}
      </div>
    </div>
  )
}

import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Ship, FileText, Clock, Route, TrendingUp, Boxes, Blocks, LogOut, LogIn,
} from 'lucide-react'
import { useAuth } from '../auth'
import { ShipLogo, Sailboat, WaveLayer, ContainerShip } from './Ships'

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
          <div className="brand-logo"><ShipLogo size={42} /></div>
          <div className="brand-text">
            <div className="brand-name">LogiChain AI</div>
            <div className="brand-sub">Maritime Edition</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((n, i) =>
            n.section
              ? <div key={i} className="nav-section">{n.section}</div>
              : (
                <NavLink key={n.to} to={n.to} end={n.end} title={n.label}>
                  <span className={`nav-ico tone-${n.tone}`}><n.icon size={17} /></span><span>{n.label}</span>
                </NavLink>
              )
          )}
        </nav>
        <div className="sidebar-sea" aria-hidden="true">
          <Sailboat className="sidebar-boat ill-bob" />
          <WaveLayer color="#176b93" height={34} amp={10} wl={240} speed={18} />
          <WaveLayer color="#18808f" height={24} amp={8} wl={360} speed={12} reverse />
        </div>
        <div className="sidebar-foot">AI · Blockchain · Predictive Analytics<br />for ocean freight</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">
            <span className="topbar-ship" aria-hidden="true"><ContainerShip className="ill-bob" /></span>
            {title}
          </div>
          <div className="topbar-right">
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

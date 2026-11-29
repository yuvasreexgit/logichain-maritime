import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Anchor, LayoutDashboard, Ship, FileText, Clock, Route, TrendingUp, Blocks, LogOut, LogIn,
} from 'lucide-react'
import { useAuth } from '../auth'

const NAV = [
  { section: 'Overview' },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/fleet', label: 'Fleet Tracking', icon: Ship },
  { to: '/shipments', label: 'Shipments (eBL)', icon: FileText },
  { section: 'AI & Optimization' },
  { to: '/predict', label: 'Delay Predictor', icon: Clock },
  { to: '/routes', label: 'Route Optimizer', icon: Route },
  { to: '/forecast', label: 'Demand Forecast', icon: TrendingUp },
  { section: 'Trust Layer' },
  { to: '/ledger', label: 'Blockchain Ledger', icon: Blocks },
]

const TITLES = {
  '/': 'Operations Dashboard', '/fleet': 'Fleet Tracking', '/shipments': 'Shipments & Electronic Bills of Lading',
  '/predict': 'AI Delay & ETA Predictor', '/routes': 'Voyage Route Optimizer', '/forecast': 'Container Demand Forecast',
  '/ledger': 'Blockchain Ledger',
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
          <div className="brand-logo"><Anchor size={22} /></div>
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
                  <n.icon size={18} /><span>{n.label}</span>
                </NavLink>
              )
          )}
        </nav>
        <div className="sidebar-foot">AI · Blockchain · Predictive Analytics<br />for ocean freight</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">{title}</div>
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
                  <LogOut size={15} /> Logout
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

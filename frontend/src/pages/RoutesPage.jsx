import { useState } from 'react'
import { Route as RouteIcon, Navigation, Waypoints, Fuel, Sparkles, MapPin, Star } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts'
import api from '../api'
import { useFetch, fmt, fmtUsd } from '../utils'
import { Card, ErrorBanner, Empty, PortSelect } from '../components/ui'
import WorldMap from '../components/WorldMap'
import { GRID, AXIS, TOOLTIP, LEGEND, SERIES } from '../chartTheme'

const ROUTE_COLORS = ['#22D3EE', '#A78BFA', '#38BDF8', '#FBBF24', '#FB7185']
const AVOIDS = [
  { key: 'suez', label: 'Suez Canal' }, { key: 'panama', label: 'Panama Canal' },
  { key: 'red_sea', label: 'Red Sea (security)' }, { key: 'malacca', label: 'Strait of Malacca' },
]
const LEG_COLORS = ['#22D3EE', '#38BDF8', '#A78BFA', '#FBBF24', '#FB7185', '#34D399', '#2DD4BF']

function VoyageTab({ ports }) {
  const [f, setF] = useState({ origin: 'CNSHA', destination: 'NLRTM', vessel_type: 'container', teu_capacity: 14000, speed_kn: 16, objective: 'balanced', avoid: [] })
  const [res, setRes] = useState(null)
  const [sel, setSel] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k) => (v) => setF({ ...f, [k]: v?.target ? v.target.value : v })
  const toggle = (k) => setF({ ...f, avoid: f.avoid.includes(k) ? f.avoid.filter((x) => x !== k) : [...f.avoid, k] })

  async function run(e) {
    e?.preventDefault()
    setBusy(true); setErr(null)
    try {
      const { data } = await api.post('/routes/optimize', { ...f, teu_capacity: Number(f.teu_capacity), speed_kn: Number(f.speed_kn) })
      setRes(data); setSel(data.recommended ?? 0)
    } catch (e2) { setErr(e2) } finally { setBusy(false) }
  }

  const routes = res?.routes || []
  const mapRoutes = routes
    .map((r, i) => ({
      path: r.path, color: ROUTE_COLORS[i % ROUTE_COLORS.length],
      weight: i === sel ? 5 : 2.5, opacity: i === sel ? 1 : 0.5, dash: i === sel ? undefined : '6 6',
      label: `${r.name} · ${fmt(r.distance_nm)} nm · ${fmt(r.duration_days, 1)} d`, onClick: () => setSel(i), _i: i,
    }))
    .sort((a, b) => (a._i === sel) - (b._i === sel)) // selected drawn last (on top)
  const tradeoff = (res?.speed_tradeoff || []).map((t) => ({ ...t, cost_k: t.total_cost_usd / 1000 }))

  return (
    <>
      <div className="grid grid-side-main">
        <Card title="Voyage request" icon={Navigation}>
          <form className="form" onSubmit={run}>
            <div className="field"><label>Origin</label><PortSelect ports={ports} value={f.origin} onChange={set('origin')} /></div>
            <div className="field"><label>Destination</label><PortSelect ports={ports} value={f.destination} onChange={set('destination')} /></div>
            <div className="form-row">
              <div className="field">
                <label>Vessel type</label>
                <select className="select" value={f.vessel_type} onChange={set('vessel_type')}>
                  <option value="container">Container</option><option value="bulk">Bulk</option><option value="tanker">Tanker</option><option value="reefer">Reefer</option>
                </select>
              </div>
              <div className="field"><label>Capacity (TEU)</label><input className="input" type="number" min="500" step="500" value={f.teu_capacity} onChange={set('teu_capacity')} /></div>
            </div>
            <div className="field">
              <label>Optimise for</label>
              <div className="tabs" style={{ width: '100%' }}>
                {[['balanced', 'Balanced'], ['time', 'Time'], ['cost', 'Cost'], ['co2', 'CO₂']].map(([k, l]) => (
                  <button type="button" key={k} className={`tab ${f.objective === k ? 'active' : ''}`} style={{ flex: 1, justifyContent: 'center' }} onClick={() => setF({ ...f, objective: k })}>{l}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Service speed</label>
              <div className="range-row">
                <input type="range" min="10" max="24" step="0.5" value={f.speed_kn} onChange={set('speed_kn')} />
                <span className="range-val">{f.speed_kn} kn</span>
              </div>
            </div>
            <div className="field">
              <label>Avoid</label>
              <div className="checks">
                {AVOIDS.map((a) => (
                  <label key={a.key} className={`check ${f.avoid.includes(a.key) ? 'on' : ''}`}>
                    <input type="checkbox" checked={f.avoid.includes(a.key)} onChange={() => toggle(a.key)} /> {a.label}
                  </label>
                ))}
              </div>
            </div>
            <button className="btn btn-primary btn-block" disabled={busy || !f.origin || !f.destination || f.origin === f.destination}>
              {busy ? <span className="spinner" /> : <Sparkles size={16} />} Optimise route
            </button>
          </form>
        </Card>

        <div className="stack">
          <ErrorBanner error={err} />
          <Card title="Route alternatives" icon={RouteIcon} className="map-card" noBody
            actions={routes.length > 0 && <div className="legend">{routes.map((r, i) => <span key={i} style={{ cursor: 'pointer', fontWeight: i === sel ? 700 : 400 }} onClick={() => setSel(i)}><i style={{ background: ROUTE_COLORS[i % ROUTE_COLORS.length] }} />{r.name}</span>)}</div>}>
            <WorldMap
              ports={ports} routes={mapRoutes} height={420}
              fitTo={routes.length ? routes.map((r) => r.path) : undefined}
              highlightPorts={[f.origin, f.destination]}
            />
          </Card>
        </div>
      </div>

      {routes.length > 0 && (
        <div className="grid grid-main-side mt">
          <Card title="Comparison" icon={Waypoints} noBody>
            <div className="table-wrap">
              <table className="table">
                <thead><tr>
                  <th>Route</th><th className="num">Distance</th><th className="num">Days</th><th className="num">Fuel</th>
                  <th className="num">CO₂</th><th className="num">Canal fees</th><th className="num">Total cost</th><th className="num">Risk</th><th className="num">Score</th>
                </tr></thead>
                <tbody>
                  {routes.map((r, i) => (
                    <tr key={i} className={`clickable ${i === sel ? 'selected' : ''}`} onClick={() => setSel(i)}>
                      <td>
                        <div className="row" style={{ gap: 7 }}>
                          <i style={{ width: 10, height: 10, borderRadius: 3, background: ROUTE_COLORS[i % ROUTE_COLORS.length], display: 'inline-block' }} />
                          <b>{r.name}</b>
                          {i === res.recommended && <span className="badge b-teal"><Star size={11} /> Recommended</span>}
                        </div>
                        {r.via?.length > 0 && <div className="small faint" style={{ marginLeft: 17 }}>via {r.via.join(' · ')}</div>}
                      </td>
                      <td className="num">{fmt(r.distance_nm)} nm</td>
                      <td className="num">{fmt(r.duration_days, 1)}</td>
                      <td className="num">{fmt(r.fuel_t)} t</td>
                      <td className="num">{fmt(r.co2_t)} t</td>
                      <td className="num">{fmtUsd(r.canal_fees_usd)}</td>
                      <td className="num"><b>{fmtUsd(r.total_cost_usd)}</b></td>
                      <td className="num">{fmt((r.risk_score || 0) * 100)}%</td>
                      <td className="num">{fmt(r.score, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Slow-steaming trade-off" icon={Fuel} actions={<span className="small faint">{routes[res.recommended ?? 0]?.name}</span>}>
            {!tradeoff.length ? <Empty>No trade-off data</Empty> : (
              <>
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={tradeoff} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                    <CartesianGrid {...GRID} />
                    <XAxis dataKey="speed_kn" {...AXIS} unit=" kn" />
                    <YAxis yAxisId="l" {...AXIS} axisLine={false} />
                    <YAxis yAxisId="r" orientation="right" {...AXIS} axisLine={false} />
                    <Tooltip {...TOOLTIP} formatter={(v, n) => [fmt(v, 1), n]} labelFormatter={(l) => `${l} knots`} />
                    <Legend {...LEGEND} />
                    <Line yAxisId="l" type="monotone" dataKey="co2_t" name="CO₂ (t)" stroke={SERIES.emerald} strokeWidth={2} dot={false} />
                    <Line yAxisId="l" type="monotone" dataKey="cost_k" name="Cost ($k)" stroke={SERIES.violet} strokeWidth={2} dot={false} />
                    <Line yAxisId="r" type="monotone" dataKey="duration_days" name="Days" stroke={SERIES.cyan} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
                <div className="small muted">Fuel burn scales roughly with speed³ — slowing down a few knots cuts CO₂ sharply at the cost of transit time.</div>
              </>
            )}
          </Card>
        </div>
      )}
    </>
  )
}

function MultiStopTab({ ports }) {
  const [picked, setPicked] = useState(['CNSHA', 'SGSIN', 'INNSA', 'AEJEA', 'NLRTM'])
  const [start, setStart] = useState('CNSHA')
  const [ret, setRet] = useState(false)
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  const toggle = (code) => setPicked(picked.includes(code) ? picked.filter((c) => c !== code) : [...picked, code])

  async function run() {
    setBusy(true); setErr(null)
    try {
      const { data } = await api.post('/routes/multi-stop', { ports: picked, start, return_to_start: ret })
      setRes(data)
    } catch (e2) { setErr(e2) } finally { setBusy(false) }
  }

  const legs = (res?.legs || []).map((l, i) => ({ path: l.path, color: LEG_COLORS[i % LEG_COLORS.length], weight: 4, label: `${i + 1}. ${l.from} → ${l.to} · ${fmt(l.distance_nm)} nm` }))
  const startValid = picked.includes(start)

  return (
    <div className="grid grid-side-main">
      <Card title="Port rotation" icon={MapPin}>
        <div className="form">
          <div className="field">
            <label>Ports to call ({picked.length})</label>
            <div className="checks" style={{ maxHeight: 260, overflowY: 'auto' }}>
              {(ports || []).map((p) => (
                <label key={p.code} className={`check ${picked.includes(p.code) ? 'on' : ''}`} title={p.name}>
                  <input type="checkbox" checked={picked.includes(p.code)} onChange={() => toggle(p.code)} /> {p.code}
                </label>
              ))}
              {!ports?.length && <span className="small faint">Ports unavailable</span>}
            </div>
          </div>
          <div className="field">
            <label>Start port</label>
            <select className="select" value={start} onChange={(e) => setStart(e.target.value)}>
              {picked.map((c) => <option key={c} value={c}>{(ports || []).find((p) => p.code === c)?.name || c} ({c})</option>)}
            </select>
          </div>
          <label className={`check ${ret ? 'on' : ''}`} style={{ alignSelf: 'flex-start' }}>
            <input type="checkbox" checked={ret} onChange={(e) => setRet(e.target.checked)} /> Return to start (round voyage)
          </label>
          <button className="btn btn-primary btn-block" onClick={run} disabled={busy || picked.length < 3 || !startValid}>
            {busy ? <span className="spinner" /> : <Sparkles size={16} />} Optimise rotation (OR-Tools)
          </button>
          <div className="small faint">Solves a Travelling-Salesman problem over real sea-lane distances with Google OR-Tools.</div>
        </div>
      </Card>
      <div className="stack">
        <ErrorBanner error={err} />
        <Card title="Optimised rotation" icon={Waypoints} className="map-card" noBody>
          <WorldMap ports={ports} routes={legs} height={420} highlightPorts={picked} fitTo={legs.length ? legs.map((l) => l.path) : undefined} />
        </Card>
        {res && (
          <Card title="Result" icon={RouteIcon}>
            <div className="seq">
              {res.sequence.map((c, i) => (
                <span key={i} className="row" style={{ gap: 6 }}>
                  <span className="seq-step"><b>{i + 1}</b>{c}</span>
                  {i < res.sequence.length - 1 && <span className="faint">→</span>}
                </span>
              ))}
            </div>
            <div className="grid grid-3 mt" style={{ gap: 10 }}>
              <div className="stat-box"><div className="k">Optimised distance</div><div className="v">{fmt(res.total_distance_nm)} nm</div></div>
              <div className="stat-box"><div className="k">Naive order distance</div><div className="v">{fmt(res.naive_distance_nm)} nm</div></div>
              <div className="stat-box"><div className="k">Saving</div><div className="v" style={{ color: '#34D399' }}>{fmt(res.saving_pct, 1)}%</div></div>
            </div>
          </Card>
        )}
      </div>
    </div>
  )
}

export default function RoutesPage() {
  const ports = useFetch('/ports')
  const [tab, setTab] = useState('voyage')
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Route optimizer</h1>
          <p>Compare sea routes on time, fuel, CO₂, canal fees and risk — or optimise a multi-port rotation.</p>
        </div>
        <div className="tabs">
          <button className={`tab ${tab === 'voyage' ? 'active' : ''}`} onClick={() => setTab('voyage')}><RouteIcon size={15} /> Voyage routing</button>
          <button className={`tab ${tab === 'multi' ? 'active' : ''}`} onClick={() => setTab('multi')}><Waypoints size={15} /> Multi-stop planner</button>
        </div>
      </div>
      <ErrorBanner error={ports.error} onRetry={ports.reload} />
      {tab === 'voyage' ? <VoyageTab ports={ports.data || []} /> : <MultiStopTab ports={ports.data || []} />}
    </>
  )
}

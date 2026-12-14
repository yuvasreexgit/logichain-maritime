import { useState, useEffect } from 'react'
import { Boxes, AlertTriangle, PackagePlus, Scale, Map as MapIcon, LineChart as LineIcon, Route, Play, History, Leaf, PiggyBank, CheckCircle2 } from 'lucide-react'
import { ComposedChart, Line, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ReferenceLine } from 'recharts'
import api from '../api'
import { useAuth } from '../auth'
import { useFetch, fmt, fmtUsd, fmtDate } from '../utils'
import { Card, Kpi, ErrorBanner, Loading, Empty, CountUp } from '../components/ui'
import InventoryMap, { INV_STATUS_COLORS } from '../components/InventoryMap'
import { useChartTheme } from '../chartTheme'

const TYPES = ['20DC', '40HC', '40RF']
const TYPE_LABELS = { '': 'All types', '20DC': "20' Dry", '40HC': "40' HC", '40RF': "40' Reefer" }
const STATUS_BADGE = { shortage: 'b-red', low: 'b-amber', healthy: 'b-green', surplus: 'b-blue' }
const STATUS_TEXT = { shortage: 'Shortage', low: 'Low', healthy: 'Healthy', surplus: 'Surplus' }

function InvStatus({ status }) {
  return <span className={`badge badge-dot ${STATUS_BADGE[status] || 'b-gray'}`}>{STATUS_TEXT[status] || status || '—'}</span>
}

function StatBox({ k, v, sub }) {
  return (
    <div className="stat-box">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {sub && <div className="faint small" style={{ marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

function PortDetail({ code, equipmentType }) {
  const det = useFetch(code ? `/inventory/${code}` : null, { skip: !code })
  const { GRID, AXIS, TOOLTIP, LEGEND, REF_LINE, SERIES } = useChartTheme()
  const [type, setType] = useState(equipmentType || '40HC')
  useEffect(() => { if (equipmentType) setType(equipmentType) }, [equipmentType])

  if (!code) return <Empty icon={MapIcon}>Click a port on the map or in the table to see its 12-week stock projection.</Empty>
  if (det.loading && !det.data) return <Loading />
  if (det.error) return <ErrorBanner error={det.error} onRetry={det.reload} />
  const d = det.data
  if (!d) return null
  const t = d.types?.[type]
  const series = t?.projection || []

  return (
    <div className="stack">
      <div className="row-between wrap" style={{ gap: 8 }}>
        <div>
          <b style={{ fontSize: 15 }}>{d.name}</b> <span className="faint">({d.port_code}) · {d.country}</span>
          {d.lanes?.length > 0 && <div className="faint small">Export lanes: {d.lanes.join(', ')}{d.forecast_driven ? ' · XGBoost forecast-driven' : ''}</div>}
        </div>
        <div className="tabs">
          {TYPES.map((x) => (
            <button key={x} className={`tab ${type === x ? 'active' : ''}`} onClick={() => setType(x)}>{x}</button>
          ))}
        </div>
      </div>
      {t && (
        <>
          <div className="grid grid-4" style={{ gap: 10 }}>
            <StatBox k="On hand" v={`${fmt(t.on_hand)} TEU`} sub={<InvStatus status={t.status} />} />
            <StatBox k="Weekly demand / supply" v={`${fmt(t.weekly_demand)} / ${fmt(t.weekly_supply)}`} sub={`net ${t.net_weekly >= 0 ? '+' : ''}${fmt(t.net_weekly)} TEU/wk`} />
            <StatBox k="Safety stock · ROP" v={`${fmt(t.safety_stock)} · ${fmt(t.reorder_point)}`} sub={`lead time ${fmt(t.lead_time_weeks, 1)} wk, z = 1.65`} />
            <StatBox k="Days of cover" v={t.days_of_cover != null ? fmt(t.days_of_cover, 1) : '—'} sub={t.breaches_safety_week ? `below SS from ${fmtDate(t.breaches_safety_week, false)}` : 'stays above SS'} />
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="week" {...AXIS} tickFormatter={(w) => fmtDate(w, false).replace(/,? \d{4}$/, '')} minTickGap={24} />
              <YAxis {...AXIS} axisLine={false} tickFormatter={(v) => fmt(v)} />
              <Tooltip {...TOOLTIP} labelFormatter={(w) => `Week of ${fmtDate(w, false)}`} formatter={(v, n) => [`${fmt(v)} TEU`, n]} />
              <Legend {...LEGEND} />
              <ReferenceLine y={0} stroke={REF_LINE} />
              <Area dataKey="projected" name="Projected stock (no action)" stroke={SERIES.accent} strokeWidth={2} fill={SERIES.accent} fillOpacity={0.08} dot={{ r: 2, fill: SERIES.accent, strokeWidth: 0 }} isAnimationActive={false} />
              <Line dataKey="target_level" name="Target level" stroke={SERIES.muted} strokeWidth={1.5} strokeDasharray="2 4" dot={false} isAnimationActive={false} />
              <Line dataKey="reorder_point" name="Reorder point" stroke={SERIES.amber} strokeWidth={1.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
              <Line dataKey="safety_stock" name="Safety stock" stroke={SERIES.coral} strokeWidth={1.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="faint small">Projection = on hand + cumulative (supply − demand), without any repositioning. Below zero means unmet bookings.</div>
        </>
      )}
    </div>
  )
}

export default function Inventory() {
  const { user } = useAuth() || {}
  const canExecute = user && ['admin', 'carrier'].includes(user.role)
  const [type, setType] = useState('')
  const [selected, setSelected] = useState(null)
  const summary = useFetch('/inventory', { params: type ? { equipment_type: type } : {} })
  const moves = useFetch('/inventory/moves', { params: { limit: 25 } })

  const [optType, setOptType] = useState('40HC')
  const [horizon, setHorizon] = useState(4)
  const [leasing, setLeasing] = useState(true)
  const [plan, setPlan] = useState(null)
  const [planErr, setPlanErr] = useState(null)
  const [running, setRunning] = useState(false)
  const [executing, setExecuting] = useState(false)
  const [executed, setExecuted] = useState(null)
  const [sailing, setSailing] = useState(null) // executed moves, replayed as boxes sailing on the map
  const [counting, setCounting] = useState(false) // stock figures count to their new values briefly
  useEffect(() => {
    if (!counting) return undefined
    const t = setTimeout(() => setCounting(false), 6000)
    return () => clearTimeout(t)
  }, [counting])

  useEffect(() => { if (type) setOptType(type) }, [type])
  useEffect(() => { setPlan(null); setExecuted(null) }, [optType, horizon, leasing])

  const s = summary.data
  const k = s?.kpis
  const ports = s?.ports || []
  // A plan is cleared whenever the viewed type changes, so map markers and move lines always agree.
  const showMoves = plan ? plan.moves : []

  async function runOptimizer() {
    setRunning(true); setPlanErr(null); setExecuted(null)
    try {
      const { data } = await api.post('/inventory/reposition', { equipment_type: optType, horizon_weeks: horizon, allow_leasing: leasing })
      setPlan(data)
      if (type !== optType) setType(optType)
    } catch (e) { setPlanErr(e) } finally { setRunning(false) }
  }

  async function executePlan() {
    if (!plan) return
    if (!window.confirm(`Execute ${plan.moves.length} moves (${fmt(plan.teu_shipped)} TEU shipped, ${fmt(plan.teu_leased)} TEU leased, ${fmtUsd(plan.total_cost_usd)})? Stock levels will be updated.`)) return
    setExecuting(true); setPlanErr(null)
    try {
      const { data } = await api.post('/inventory/reposition/execute', { equipment_type: plan.equipment_type, horizon_weeks: plan.horizon_weeks, allow_leasing: plan.allow_leasing })
      setExecuted(data)
      setSailing({ id: data.plan_id || Date.now(), moves: plan.moves })
      setCounting(true)
      setPlan(null)
      summary.reload(); moves.reload()
    } catch (e) { setPlanErr(e) } finally { setExecuting(false) }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Container inventory</h1>
          <p>Empty-equipment stock per port, safety stock at a 95% service level, and OR-Tools repositioning of empties from surplus to deficit ports.</p>
        </div>
        <div className="tabs">
          {['', ...TYPES].map((x) => (
            <button key={x || 'all'} className={`tab ${type === x ? 'active' : ''}`} onClick={() => setType(x)}>{TYPE_LABELS[x]}</button>
          ))}
        </div>
      </div>
      <ErrorBanner error={summary.error} onRetry={summary.reload} />

      <div className="kpis">
        <Kpi icon={Boxes} label="Total empties" value={k ? <CountUp value={k.total_empties_teu} animate={counting} /> : '—'} sub={`TEU · ${TYPE_LABELS[type]}`} loading={summary.loading && !k} />
        <Kpi icon={AlertTriangle} tint="red" label="Ports in shortage" value={k ? fmt(k.ports_shortage) : '—'} sub={k ? `+${fmt(k.ports_low)} below reorder point` : ''} loading={summary.loading && !k} />
        <Kpi icon={PackagePlus} tint="blue" label="Ports in surplus" value={k ? fmt(k.ports_surplus) : '—'} sub={k ? `${fmt(k.stock_above_max_teu)} TEU above max level` : ''} loading={summary.loading && !k} />
        <Kpi icon={Scale} tint="amber" label="Weekly imbalance" value={k ? `${fmt(k.weekly_deficit_teu)}` : '—'} sub="TEU/wk net outflow at export ports" loading={summary.loading && !k} />
      </div>

      <div className="grid grid-2">
        <Card
          title={plan ? `Repositioning plan · ${plan.equipment_type}` : 'Port stock status'}
          icon={MapIcon}
          className="map-card"
          noBody
          actions={
            <div className="legend">
              {Object.entries(INV_STATUS_COLORS).map(([st, c]) => <span key={st}><i style={{ background: c }} />{STATUS_TEXT[st]}</span>)}
              {plan && <span><i style={{ background: 'var(--accent)', borderRadius: 2 }} />Empty move</span>}
              {plan && <span><i style={{ border: '1.5px dashed var(--violet)', background: 'transparent' }} />Lease</span>}
            </div>
          }
        >
          {summary.loading && !s ? <Loading /> : (
            <InventoryMap ports={ports} moves={showMoves} selected={selected} onSelect={setSelected} height={430} sailing={sailing} />
          )}
        </Card>
        <Card title={selected ? `Port detail · ${selected}` : 'Port detail'} icon={LineIcon}>
          <PortDetail key={`${selected}-${executed?.plan_id || ""}`} code={selected} equipmentType={type || null} />
        </Card>
      </div>

      <div className="grid grid-main-side mt">
        <Card title={`Stock by port · ${TYPE_LABELS[type]}`} icon={Boxes} noBody>
          {summary.loading && !s ? <Loading /> : !ports.length ? <Empty>No inventory data</Empty> : (
            <div className="table-wrap" style={{ maxHeight: 520, overflowY: 'auto' }}>
              <table className="table">
                <thead>
                  <tr><th>Port</th><th className="num">On hand</th><th className="num">Safety stock</th><th className="num">Net / wk</th><th className="num">Days of cover</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {ports.map((p) => (
                    <tr key={p.port_code} className={`clickable ${selected === p.port_code ? 'selected' : ''}`} onClick={() => setSelected(p.port_code)}>
                      <td><b>{p.name}</b> <span className="faint small">{p.port_code}</span><div className="faint small">{p.role}</div></td>
                      <td className="num"><b><CountUp value={p.on_hand} animate={counting} /></b></td>
                      <td className="num">{fmt(p.safety_stock)}</td>
                      <td className="num" style={{ color: p.net_weekly < 0 ? 'var(--danger)' : 'var(--success)' }}>{p.net_weekly >= 0 ? '+' : ''}{fmt(p.net_weekly)}</td>
                      <td className="num">{p.days_of_cover != null ? fmt(p.days_of_cover, 1) : '—'}</td>
                      <td><InvStatus status={p.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Repositioning optimizer" icon={Route}>
          <div className="form">
            <div className="field">
              <label>Equipment type</label>
              <select className="select" value={optType} onChange={(e) => setOptType(e.target.value)}>
                {TYPES.map((x) => <option key={x} value={x}>{x} · {TYPE_LABELS[x]}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Planning horizon</label>
              <select className="select" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
                {[1, 2, 4, 6, 8, 12].map((w) => <option key={w} value={w}>{w} week{w > 1 ? 's' : ''}</option>)}
              </select>
            </div>
            <label className={`check ${leasing ? 'on' : ''}`}>
              <input type="checkbox" checked={leasing} onChange={(e) => setLeasing(e.target.checked)} />
              Allow short-term leasing when cheaper than shipping empties
            </label>
            <button className="btn btn-primary btn-block" onClick={runOptimizer} disabled={running}>
              {running ? <><span className="spinner" /> Solving…</> : <><Play size={16} /> Run repositioning optimizer</>}
            </button>
          </div>
          {planErr && <div className="mt"><ErrorBanner error={planErr} /></div>}
          {executed && (
            <div className="banner banner-ok mt">
              <CheckCircle2 size={18} />
              <div>Plan <b>{executed.plan_id}</b> executed: {fmt(executed.executed_moves)} moves, {fmt(executed.teu_shipped)} TEU shipped, {fmt(executed.teu_leased)} TEU leased, {fmtUsd(executed.total_cost_usd)}.</div>
            </div>
          )}
          {plan && (
            <div className="stack mt">
              <div className="grid grid-2" style={{ gap: 10 }}>
                <StatBox k="Optimized cost" v={fmtUsd(plan.total_cost_usd)} sub={`ship ${fmtUsd(plan.shipping_cost_usd)} · lease ${fmtUsd(plan.leasing_cost_usd)} · storage ${fmtUsd(plan.storage_cost_usd)}`} />
                <StatBox k="Savings vs baseline" v={plan.savings_pct != null ? `${fmt(plan.savings_pct, 1)}%` : '—'} sub={`baseline ${fmtUsd(plan.baseline.total_cost_usd)} (greedy nearest)`} />
                <StatBox k="CO₂ (empty moves)" v={`${fmt(plan.total_co2_t, 1)} t`} sub={`baseline ${fmt(plan.baseline.total_co2_t, 1)} t`} />
                <StatBox k="TEU shipped / leased" v={`${fmt(plan.teu_shipped)} / ${fmt(plan.teu_leased)}`} sub={plan.unmet_teu ? `${fmt(plan.unmet_teu)} TEU unmet` : `${fmt(plan.total_demand_teu)} TEU required`} />
              </div>
              <div className="row faint small" style={{ gap: 12 }}>
                <span><PiggyBank size={14} style={{ verticalAlign: -2 }} /> {plan.savings_usd != null ? `${fmtUsd(plan.savings_usd)} saved` : 'not comparable'}</span>
                <span><Leaf size={14} style={{ verticalAlign: -2 }} /> {fmt(plan.co2_savings_t, 1)} t CO₂ avoided</span>
                {plan.all_leasing_cost_usd != null && <span>All-leasing: {fmtUsd(plan.all_leasing_cost_usd)}</span>}
              </div>
              {canExecute ? (
                <button className="btn btn-dark btn-block" onClick={executePlan} disabled={executing || !plan.moves.length}>
                  {executing ? <><span className="spinner" /> Executing…</> : <><CheckCircle2 size={16} /> Execute plan</>}
                </button>
              ) : (
                <div className="faint small">Only admin and carrier users can execute a plan.</div>
              )}
              <div className="faint small">{plan.solver} · horizon {plan.horizon_weeks} wk</div>
            </div>
          )}
        </Card>
      </div>

      {plan && (
        <Card title={`Planned moves · ${plan.equipment_type}`} icon={Route} noBody className="mt">
          {!plan.moves.length ? <Empty>No repositioning needed — every port is at or above target.</Empty> : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>From</th><th>To</th><th className="num">TEU</th><th className="num">Distance</th><th className="num">Transit</th><th className="num">$/TEU</th><th className="num">Cost</th><th className="num">CO₂ t</th></tr>
                </thead>
                <tbody>
                  {plan.moves.map((m, i) => (
                    <tr key={i}>
                      <td>{m.mode === 'lease' ? <span className="badge b-violet">Lease</span> : <><b>{m.from_name}</b> <span className="faint small">{m.from}</span></>}</td>
                      <td><b>{m.to_name}</b> <span className="faint small">{m.to}</span></td>
                      <td className="num"><b>{fmt(m.qty_teu)}</b></td>
                      <td className="num">{m.mode === 'lease' ? '—' : `${fmt(m.distance_nm)} nm`}</td>
                      <td className="num">{m.mode === 'lease' ? '—' : `${fmt(m.transit_days, 1)} d`}</td>
                      <td className="num">{fmtUsd(m.cost_per_teu)}</td>
                      <td className="num">{fmtUsd(m.cost_usd)}</td>
                      <td className="num">{fmt(m.co2_t, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Card title="Recent executed moves" icon={History} noBody className="mt">
        {moves.loading && !moves.data ? <Loading /> : !moves.data?.length ? <Empty icon={History}>No repositioning plans executed yet.</Empty> : (
          <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
            <table className="table">
              <thead>
                <tr><th>When</th><th>Plan</th><th>Type</th><th>From</th><th>To</th><th className="num">TEU</th><th className="num">Cost</th><th>By</th></tr>
              </thead>
              <tbody>
                {moves.data.map((m) => (
                  <tr key={m.id}>
                    <td className="small">{fmtDate(m.created_at)}</td>
                    <td className="mono small">{m.plan_id}</td>
                    <td>{m.equipment_type}</td>
                    <td>{m.from === 'LEASE' ? <span className="badge b-violet">Lease</span> : m.from_name}</td>
                    <td>{m.to_name}</td>
                    <td className="num">{fmt(m.qty_teu)}</td>
                    <td className="num">{fmtUsd(m.cost_usd)}</td>
                    <td>{m.created_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <RealEmpties />
    </>
  )
}

const fmtMonth = (iso) => new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })

/** Real-world evidence for this module: monthly empty-container flows at LA and Long Beach (public port statistics). */
function RealEmpties() {
  const r = useFetch('/inventory/real-empties', { params: { months: 36 } })
  const { GRID, AXIS, TOOLTIP, LEGEND, SERIES } = useChartTheme()
  const [port, setPort] = useState('USLAX')
  const p = r.data?.ports?.find((x) => x.port === port) || r.data?.ports?.[0]
  const l = p?.last12
  return (
    <Card
      title="Real empty-container imbalance · San Pedro Bay ports"
      icon={Scale}
      className="mt"
      actions={
        <div className="tabs">
          {(r.data?.ports || []).map((x) => (
            <button key={x.port} className={`tab ${p?.port === x.port ? 'active' : ''}`} onClick={() => setPort(x.port)}>{x.name}</button>
          ))}
        </div>
      }
    >
      <ErrorBanner error={r.error} onRetry={r.reload} />
      {r.loading && !r.data ? <Loading /> : !p ? <Empty>No real data</Empty> : (
        <>
          <p className="small" style={{ marginTop: 0, lineHeight: 1.6 }}>
            <span className="badge b-green">Real data</span>{' '}
            In the last 12 months <b>{fmt(l.loaded_imports_teu)} TEU arrived full</b> at {p.name} but only{' '}
            <b>{fmt(l.loaded_exports_teu)} TEU left full</b>. <b>{Math.round(l.empty_share_of_exports * 100)}% of all outgoing containers left empty</b>{' '}
            ({fmt(l.empty_exports_teu)} TEU). This is the imbalance the repositioning optimizer above is built to manage.
          </p>
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={p.monthly} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="month" {...AXIS} tickFormatter={fmtMonth} minTickGap={24} />
              <YAxis {...AXIS} axisLine={false} tickFormatter={(v) => fmt(v)} />
              <Tooltip {...TOOLTIP} labelFormatter={fmtMonth} formatter={(v, n) => [`${fmt(v)} TEU`, n]} />
              <Legend {...LEGEND} />
              <Area dataKey="loaded_imports" name="Arrived full (loaded imports)" stroke={SERIES.accent} fill={SERIES.accent} fillOpacity={0.08} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="empty_exports" name="Left empty (empty exports)" stroke={SERIES.violet} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="loaded_exports" name="Left full (loaded exports)" stroke={SERIES.muted} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="small faint">Source: {p.source}. Latest month {fmtMonth(p.last_month)}.</div>
        </>
      )}
    </Card>
  )
}

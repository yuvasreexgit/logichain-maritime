import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  FileBarChart, Ship, Package, Clock, Leaf, Bell, Boxes, Blocks, Download, Printer, AlertTriangle,
} from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts'
import { useAuth } from '../auth'
import { useFetch, fmt, fmtUsd, fmtDate, STATUS_LABELS } from '../utils'
import { Card, ErrorBanner, Loading, Empty, Kpi, RiskBadge } from '../components/ui'
import { useChartTheme } from '../chartTheme'
import '../insights.css'

const PERIODS = [7, 30, 90]
const ACTION_LABELS = { MINT: 'eBL minted', EVENT: 'Custody event', TRANSFER: 'Title transfer' }

function csvCell(v) {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function buildCsv(d) {
  const rows = [[`LogiChain report - last ${d.period_days} days`, d.from, d.to], []]
  const section = (title, header, body) => { rows.push([title], header, ...body, []) }
  section('Fleet KPIs', ['Metric', 'Value'], [
    ['Total vessels', d.fleet.total_vessels], ['Active vessels', d.fleet.active_vessels],
    ['Avg predicted delay (h)', d.fleet.avg_predicted_delay_h], ['On-time %', d.fleet.on_time_pct],
    ['Fuel (t)', d.fleet.fuel_t], ['CO2 (t)', d.fleet.co2_t],
  ])
  section('Shipments by status', ['Status', 'Count'], Object.entries(d.shipments.by_status).map(([k, v]) => [STATUS_LABELS[k] || k, v]))
  section('Alerts by type', ['Type', 'Count'], Object.entries(d.alerts.by_type))
  section('Alerts by severity', ['Severity', 'Count'], Object.entries(d.alerts.by_severity))
  section('Inventory repositioning', ['Metric', 'Value'], [
    ['Moves executed', d.inventory.moves_executed], ['TEU moved', d.inventory.teu_moved],
    ['Cost (USD)', d.inventory.cost_usd], ['CO2 (t)', d.inventory.co2_t],
  ])
  section('Blockchain activity', ['Action', 'Transactions'], Object.entries(d.blockchain.by_action).map(([k, v]) => [ACTION_LABELS[k] || k, v]))
  section('Top delayed vessels', ['Vessel', 'From', 'To', 'Predicted delay (h)', 'Risk', 'ETA predicted'],
    d.top_delayed_vessels.map((v) => [v.name, v.origin, v.destination, v.predicted_delay_h, v.delay_risk, v.eta_predicted]))
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
}

function downloadCsv(d) {
  const blob = new Blob(['﻿' + buildCsv(d)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `logichain-report-${d.period_days}d-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function KV({ rows }) {
  return (
    <table className="table ins-kv">
      <tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{v}</td></tr>)}</tbody>
    </table>
  )
}

export default function Reports() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [days, setDays] = useState(30)
  const { data: d, error, loading, reload } = useFetch('/reports/summary', { params: { days }, skip: !user })
  const { GRID, AXIS, BAR_TOOLTIP, SERIES, RISK, CATEGORICAL, axisTick } = useChartTheme()

  if (!user) {
    return (
      <Card title="Reports" icon={FileBarChart}>
        <Empty icon={FileBarChart}>
          Sign in to view operational reports.{' '}
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/login?next=/reports')}>Sign in</button>
        </Empty>
      </Card>
    )
  }

  const statusData = d ? Object.entries(d.shipments.by_status).map(([k, v]) => ({ name: STATUS_LABELS[k] || k, value: v })) : []
  const alertData = d ? ['high', 'medium', 'low'].map((s) => ({ name: s, value: d.alerts.by_severity[s] || 0 })).filter((x) => x.value) : []
  const chainData = d ? Object.entries(d.blockchain.by_action).map(([k, v]) => ({ name: ACTION_LABELS[k] || k, value: v })) : []

  return (
    <div className="ins-report">
      <div className="page-head row-between wrap">
        <div>
          <h1>Operations report</h1>
          <p>Fleet, shipment, alert, inventory and blockchain activity for the last {days} days
            {d ? <> ({fmtDate(d.from, false)} – {fmtDate(d.to, false)})</> : null}.</p>
        </div>
        <div className="row ins-no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="ins-seg" role="group" aria-label="Report period">
            {PERIODS.map((p) => (
              <button key={p} type="button" className={p === days ? 'active' : ''} aria-pressed={p === days} onClick={() => setDays(p)}>{p} days</button>
            ))}
          </div>
          <button className="btn btn-ghost btn-sm" disabled={!d} onClick={() => downloadCsv(d)}><Download size={15} /> Download CSV</button>
          <button className="btn btn-primary btn-sm" disabled={!d} onClick={() => window.print()}><Printer size={15} /> Download PDF</button>
        </div>
      </div>
      <div className="ins-print-only ins-print-head">LogiChain AI — Maritime · Operations report · last {days} days · generated {fmtDate(new Date().toISOString())}</div>
      <ErrorBanner error={error} onRetry={reload} />
      {loading && !d ? <Loading label="Building report…" /> : !d ? null : (
        <>
          <div className="kpis">
            <Kpi icon={Ship} label="Active vessels" value={`${fmt(d.fleet.active_vessels)} / ${fmt(d.fleet.total_vessels)}`} sub={`${fmt(d.fleet.on_time_pct, 1)}% on time (<24 h delay)`} tint="blue" />
            <Kpi icon={Clock} label="Avg predicted delay" value={`${fmt(d.fleet.avg_predicted_delay_h, 1)} h`} sub={`${fmt(d.alerts.total)} open alerts`} tint="amber" />
            <Kpi icon={Package} label="Shipments" value={fmt(d.shipments.total)} sub={`${fmt(d.shipments.created_in_period)} created in period`} tint="teal" />
            <Kpi icon={Leaf} label="Fleet CO₂ (est.)" value={`${fmt(d.fleet.co2_t)} t`} sub={`${fmt(d.fleet.fuel_t)} t fuel over ${d.period_days} d`} tint="green" />
          </div>

          <div className="grid grid-3 ins-charts">
            <Card title="Shipments by status" icon={Package}>
              {statusData.length === 0 ? <Empty>No shipments</Empty> : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={statusData} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid {...GRID} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} {...AXIS} />
                    <YAxis type="category" dataKey="name" width={110} {...AXIS} tick={axisTick({ fill: SERIES.text })} axisLine={false} />
                    <Tooltip {...BAR_TOOLTIP} formatter={(v) => [v, 'Shipments']} />
                    <Bar dataKey="value" fill={SERIES.accent} fillOpacity={0.85} radius={3} maxBarSize={16} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>
            <Card title="Open alerts by severity" icon={Bell}>
              {alertData.length === 0 ? <Empty>No open alerts</Empty> : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={alertData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid {...GRID} vertical={false} />
                    <XAxis dataKey="name" {...AXIS} />
                    <YAxis allowDecimals={false} {...AXIS} />
                    <Tooltip {...BAR_TOOLTIP} formatter={(v) => [v, 'Alerts']} />
                    <Bar dataKey="value" radius={4} maxBarSize={48} isAnimationActive={false}>
                      {alertData.map((a) => <Cell key={a.name} fill={RISK[a.name]} fillOpacity={0.85} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>
            <Card title="Blockchain transactions" icon={Blocks}>
              {chainData.length === 0 ? <Empty>No ledger activity in this period</Empty> : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={chainData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid {...GRID} vertical={false} />
                    <XAxis dataKey="name" {...AXIS} />
                    <YAxis allowDecimals={false} {...AXIS} />
                    <Tooltip {...BAR_TOOLTIP} formatter={(v) => [v, 'Transactions']} />
                    <Bar dataKey="value" radius={4} maxBarSize={48} isAnimationActive={false}>
                      {chainData.map((c, i) => <Cell key={c.name} fill={CATEGORICAL[(i + 1) % CATEGORICAL.length]} fillOpacity={0.85} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>
          </div>

          <Card title="Top 5 most-delayed vessels" icon={AlertTriangle} noBody>
            {d.top_delayed_vessels.length === 0 ? <div className="card-body"><Empty>No vessels underway</Empty></div> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Vessel</th><th>Voyage</th><th className="num">Predicted delay</th><th>Risk</th><th>ETA (AI)</th></tr></thead>
                  <tbody>
                    {d.top_delayed_vessels.map((v) => (
                      <tr key={v.id}>
                        <td><b>{v.name}</b></td>
                        <td>{v.origin} → {v.destination}</td>
                        <td className="num">+{fmt(v.predicted_delay_h, 1)} h</td>
                        <td><RiskBadge risk={v.delay_risk} /></td>
                        <td>{fmtDate(v.eta_predicted)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid grid-3 ins-tables">
            <Card title="Fleet & emissions" icon={Leaf} noBody>
              <KV rows={[
                ['Vessels (active / total)', `${fmt(d.fleet.active_vessels)} / ${fmt(d.fleet.total_vessels)}`],
                ['On-time rate', `${fmt(d.fleet.on_time_pct, 1)}%`],
                ['Fuel burn / day', `${fmt(d.fleet.fuel_t_per_day, 1)} t`],
                [`Fuel (${d.period_days} d)`, `${fmt(d.fleet.fuel_t)} t`],
                [`CO₂ (${d.period_days} d)`, `${fmt(d.fleet.co2_t)} t`],
              ]} />
              <div className="card-body small muted">{d.fleet.note}</div>
            </Card>
            <Card title="Inventory repositioning" icon={Boxes} noBody>
              <KV rows={[
                ['Moves executed', fmt(d.inventory.moves_executed)],
                ['TEU moved', fmt(d.inventory.teu_moved)],
                ['Cost', fmtUsd(d.inventory.cost_usd)],
                ['CO₂', `${fmt(d.inventory.co2_t, 1)} t`],
              ]} />
            </Card>
            <Card title="Alerts & ledger" icon={Bell} noBody>
              <KV rows={[
                ...Object.entries(d.alerts.by_type).map(([k, v]) => [`Alerts: ${k}`, fmt(v)]),
                [`Ledger tx (${d.period_days} d / all)`, `${fmt(d.blockchain.tx_in_period)} / ${fmt(d.blockchain.tx_total)}`],
                ['Ledger mode', d.blockchain.mode],
              ]} />
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

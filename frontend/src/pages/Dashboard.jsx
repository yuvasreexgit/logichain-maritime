import { Ship, Package, Clock, CheckCircle2, Leaf, FileText, Boxes, Bell, AlertTriangle, Thermometer, CloudLightning, Anchor } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts'
import { useFetch, fmt, fmtPct, fmtDate, RISK_COLORS } from '../utils'
import { Card, Kpi, ErrorBanner, Loading, Empty, ChainBadge } from '../components/ui'
import WorldMap from '../components/WorldMap'
import VoyageStrip from '../components/VoyageStrip'
import { GRID, AXIS, BAR_TOOLTIP } from '../chartTheme'

const ALERT_ICON = { delay: Clock, temperature: Thermometer, congestion: Anchor, weather: CloudLightning }
const SEV_TINT = { high: 'tint-red', medium: 'tint-amber', low: 'tint-blue' }

export default function Dashboard() {
  const kpis = useFetch('/dashboard/kpis', { interval: 15000 })
  const vessels = useFetch('/vessels', { interval: 10000 })
  const ports = useFetch('/ports')
  const alerts = useFetch('/alerts', { interval: 20000 })

  const k = kpis.data
  const offlineErr = kpis.error || vessels.error
  const delayData = (vessels.data || [])
    .map((v) => ({ name: v.name.replace(/^MV\s+/, ''), delay: Number(v.predicted_delay_h || 0), risk: v.delay_risk }))
    .sort((a, b) => b.delay - a.delay)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Ocean freight at a glance</h1>
          <p>Live fleet positions, AI-predicted delays and blockchain-secured shipments.</p>
        </div>
        <div className="row"><ChainBadge mode={k?.chain_mode} /><span className="badge b-gray">Auto-refresh 10s</span></div>
      </div>

      <ErrorBanner error={offlineErr} onRetry={() => { kpis.reload(); vessels.reload(); ports.reload(); alerts.reload() }} />

      <div className="kpis">
        <Kpi icon={Ship} label="Active vessels" value={fmt(k?.active_vessels)} sub={`${fmt(k?.teu_in_transit)} TEU in transit`} tint="blue" loading={kpis.loading && !k} />
        <Kpi icon={Package} label="Shipments in transit" value={fmt(k?.shipments_in_transit)} sub={`${fmt(k?.ebls_issued)} eBLs issued on-chain`} tint="teal" loading={kpis.loading && !k} />
        <Kpi icon={Clock} label="Avg predicted delay" value={k ? `${fmt(k.avg_predicted_delay_h, 1)} h` : '—'} sub={`${fmt(k?.alerts_open)} open alerts`} tint="amber" loading={kpis.loading && !k} />
        <Kpi icon={CheckCircle2} label="On-time rate" value={fmtPct(k?.on_time_rate)} sub="Vessels predicted within 24 h of schedule" tint="green" loading={kpis.loading && !k} />
      </div>

      <VoyageStrip vessels={vessels.data} />

      <div className="grid grid-main-side">
        <Card
          title="Global fleet & port congestion" icon={Ship} className="map-card" noBody
          actions={
            <div className="legend">
              <span><i style={{ background: RISK_COLORS.low }} />Low</span>
              <span><i style={{ background: RISK_COLORS.medium }} />Medium</span>
              <span><i style={{ background: RISK_COLORS.high }} />High risk</span>
              <span><i style={{ background: '#22D3EE', opacity: .6 }} />Port</span>
            </div>
          }
        >
          <WorldMap vessels={vessels.data || []} ports={ports.data || []} height={440} />
        </Card>

        <Card title="Live alerts" icon={Bell} noBody actions={alerts.data && <span className="badge b-red">{alerts.data.length}</span>}>
          {alerts.loading && !alerts.data ? <Loading /> :
            !alerts.data?.length ? <Empty icon={Bell}>{alerts.error ? 'Alerts unavailable' : 'No open alerts'}</Empty> : (
              <div className="alert-list">
                {alerts.data.map((a) => {
                  const Ico = ALERT_ICON[a.type] || AlertTriangle
                  return (
                    <div key={a.id} className="alert-item">
                      <div className={`alert-ico ${SEV_TINT[a.severity] || 'tint-blue'}`}><Ico size={16} /></div>
                      <div style={{ minWidth: 0 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <span className="alert-title">{a.title}</span>
                          <span className={`badge b-${a.severity}`}>{a.severity}</span>
                        </div>
                        <div className="alert-msg">{a.message}</div>
                        <div className="alert-time">{fmtDate(a.created_at)}</div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
        </Card>
      </div>

      <div className="grid grid-main-side mt">
        <Card title="AI-predicted delay by vessel (hours)" icon={Clock}>
          {!delayData.length ? (vessels.loading ? <Loading /> : <Empty>No vessel data</Empty>) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={delayData} margin={{ top: 8, right: 8, left: -10, bottom: 40 }}>
                <defs>
                  {Object.entries({ ...RISK_COLORS, none: '#22D3EE' }).map(([k, c]) => (
                    <linearGradient key={k} id={`bar-${k}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor={c} stopOpacity={0.95} />
                      <stop offset="1" stopColor={c} stopOpacity={0.2} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid {...GRID} vertical={false} />
                <XAxis dataKey="name" {...AXIS} angle={-30} textAnchor="end" interval={0} height={60} />
                <YAxis {...AXIS} axisLine={false} />
                <Tooltip {...BAR_TOOLTIP} formatter={(v) => [`${fmt(v, 1)} h`, 'Predicted delay']} />
                <Bar dataKey="delay" radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {delayData.map((d, i) => <Cell key={i} fill={`url(#bar-${RISK_COLORS[d.risk] ? d.risk : 'none'})`} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Sustainability & trust" icon={Leaf}>
          <div className="stack" style={{ gap: 12 }}>
            <div className="stat-box row-between">
              <div><div className="k">CO₂ emitted (last 30 days)</div><div className="v">{fmt(k?.co2_tonnes_30d)} t</div></div>
              <div className="kpi-icon tint-green"><Leaf size={18} /></div>
            </div>
            <div className="stat-box row-between">
              <div><div className="k">Electronic Bills of Lading</div><div className="v">{fmt(k?.ebls_issued)} tokens minted</div></div>
              <div className="kpi-icon tint-violet"><FileText size={18} /></div>
            </div>
            <div className="stat-box row-between">
              <div><div className="k">Containers in transit</div><div className="v">{fmt(k?.teu_in_transit)} TEU</div></div>
              <div className="kpi-icon tint-blue"><Boxes size={18} /></div>
            </div>
            <div className="small muted">
              Every shipment's document hash, custody events and title transfers are anchored on the
              {k?.chain_mode === 'ethereum' ? ' Ethereum (Hardhat) chain' : ' ledger'} — tamper-evident end to end.
            </div>
          </div>
        </Card>
      </div>
    </>
  )
}

import { useState, useEffect } from 'react'
import { TrendingUp, Lightbulb, BarChart3 } from 'lucide-react'
import { ComposedChart, Line, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ReferenceLine } from 'recharts'
import { useFetch, fmt, fmtPct, fmtDate } from '../utils'
import { Card, ErrorBanner, Loading, Empty } from '../components/ui'
import { GRID, AXIS, TOOLTIP, LEGEND, REF_LINE, SERIES } from '../chartTheme'

export default function Forecast() {
  const lanes = useFetch('/forecast/lanes')
  const [lane, setLane] = useState('')
  const [weeks, setWeeks] = useState(12)

  useEffect(() => {
    if (!lane && lanes.data?.length) setLane(lanes.data[0].lane)
  }, [lanes.data, lane])

  const fc = useFetch('/forecast/demand', { params: { lane, weeks }, skip: !lane })
  const d = fc.data

  const hist = d?.history || []
  const fut = d?.forecast || []
  const lastHist = hist[hist.length - 1]
  const chart = [
    ...hist.map((h, i) => (
      // the last actual point also starts the forecast line/band so they connect visually
      i === hist.length - 1 && fut.length
        ? { week: h.week, actual: h.teu, forecast: h.teu, band: [h.teu, h.teu] }
        : { week: h.week, actual: h.teu }
    )),
    ...fut.map((f) => ({ week: f.week, forecast: f.teu, band: [f.lower, f.upper] })),
  ]

  const total = fut.reduce((s, f) => s + (f.teu || 0), 0)
  const peak = fut.reduce((p, f) => (!p || f.teu > p.teu ? f : p), null)
  const histAvg = hist.length ? hist.slice(-12).reduce((s, h) => s + h.teu, 0) / Math.min(12, hist.length) : 0
  const futAvg = fut.length ? total / fut.length : 0
  const growth = histAvg ? (futAvg - histAvg) / histAvg : null
  const laneLabel = lanes.data?.find((l) => l.lane === lane)?.label || lane

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Container demand forecast</h1>
          <p>Weekly TEU demand per trade lane — plan sailings, capacity and empty-container repositioning ahead of time.</p>
        </div>
        <div className="row">
          <select className="select" style={{ width: 260 }} value={lane} onChange={(e) => setLane(e.target.value)} disabled={!lanes.data?.length}>
            {!lanes.data?.length && <option value="">{lanes.loading ? 'Loading lanes…' : 'No lanes'}</option>}
            {(lanes.data || []).map((l) => <option key={l.lane} value={l.lane}>{l.label} ({l.lane})</option>)}
          </select>
          <select className="select" style={{ width: 130 }} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {[4, 8, 12, 16, 26].map((w) => <option key={w} value={w}>{w} weeks</option>)}
          </select>
        </div>
      </div>
      <ErrorBanner error={lanes.error || fc.error} onRetry={() => { lanes.reload(); fc.reload() }} />

      <div className="kpis">
        <div className="card kpi"><div className="kpi-icon tint-teal"><BarChart3 size={20} /></div><div><div className="kpi-label">Forecast total</div><div className="kpi-value">{fmt(total)}</div><div className="kpi-sub">TEU over {weeks} weeks</div></div></div>
        <div className="card kpi"><div className="kpi-icon tint-blue"><TrendingUp size={20} /></div><div><div className="kpi-label">Avg weekly demand</div><div className="kpi-value">{fmt(futAvg)}</div><div className="kpi-sub">vs {fmt(histAvg)} last 12 wks</div></div></div>
        <div className="card kpi"><div className={`kpi-icon ${growth >= 0 ? 'tint-green' : 'tint-red'}`}><TrendingUp size={20} /></div><div><div className="kpi-label">Trend</div><div className="kpi-value">{growth == null ? '—' : `${growth >= 0 ? '+' : ''}${fmtPct(growth)}`}</div><div className="kpi-sub">forecast vs recent actuals</div></div></div>
        <div className="card kpi"><div className="kpi-icon tint-violet"><BarChart3 size={20} /></div><div><div className="kpi-label">Model accuracy</div><div className="kpi-value">{d?.metrics?.mape != null ? fmtPct(1 - d.metrics.mape) : '—'}</div><div className="kpi-sub">MAPE {d?.metrics?.mape != null ? fmtPct(d.metrics.mape) : '—'}</div></div></div>
      </div>

      <div className="grid grid-main-side">
        <Card title={`${laneLabel} · ${d?.unit || 'TEU/week'}`} icon={TrendingUp} actions={d?.metrics?.model && <span className="badge b-violet">{d.metrics.model}</span>}>
          {fc.loading && !d ? <Loading /> : !chart.length ? <Empty>Select a lane to view the forecast</Empty> : (
            <ResponsiveContainer width="100%" height={380}>
              <ComposedChart data={chart} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="fc-actual" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor={SERIES.cyan} stopOpacity={0.35} />
                    <stop offset="1" stopColor={SERIES.cyan} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="week" {...AXIS} tickFormatter={(w) => fmtDate(w, false).replace(/,? \d{4}$/, '')} minTickGap={30} />
                <YAxis {...AXIS} axisLine={false} tickFormatter={(v) => fmt(v)} domain={['auto', 'auto']} />
                <Tooltip
                  {...TOOLTIP}
                  labelFormatter={(w) => `Week of ${fmtDate(w, false)}`}
                  formatter={(v, n) => Array.isArray(v) ? [`${fmt(v[0])} – ${fmt(v[1])}`, '95% interval'] : [fmt(v), n]}
                />
                <Legend {...LEGEND} />
                <Area dataKey="band" name="Confidence band" stroke="none" fill={SERIES.violet} fillOpacity={0.14} isAnimationActive={false} />
                <Area dataKey="actual" name="Actual TEU" stroke={SERIES.cyan} strokeWidth={2} fill="url(#fc-actual)" dot={false} isAnimationActive={false} />
                <Line dataKey="forecast" name="Forecast TEU" stroke={SERIES.violet} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 2, fill: SERIES.violet, strokeWidth: 0 }} isAnimationActive={false} />
                {lastHist && <ReferenceLine x={lastHist.week} stroke={REF_LINE} strokeDasharray="3 3" label={{ value: 'Today', fontSize: 11, fill: SERIES.muted, position: 'insideTopLeft' }} />}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </Card>

        <div className="stack">
          <Card title="Recommendation" icon={Lightbulb}>
            {d?.recommendation
              ? <div style={{ lineHeight: 1.65 }}>{d.recommendation}</div>
              : <div className="faint small">{fc.loading ? 'Generating…' : 'No recommendation available.'}</div>}
            {peak && <div className="stat-box mt"><div className="k">Peak week</div><div className="v">{fmtDate(peak.week, false)} · {fmt(peak.teu)} TEU</div></div>}
          </Card>
          <Card title="Forecast table" icon={BarChart3} noBody>
            {!fut.length ? <Empty>—</Empty> : (
              <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}>
                <table className="table">
                  <thead><tr><th>Week</th><th className="num">TEU</th><th className="num">Range</th></tr></thead>
                  <tbody>
                    {fut.map((f) => (
                      <tr key={f.week}><td>{fmtDate(f.week, false)}</td><td className="num"><b>{fmt(f.teu)}</b></td><td className="num faint">{fmt(f.lower)} – {fmt(f.upper)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

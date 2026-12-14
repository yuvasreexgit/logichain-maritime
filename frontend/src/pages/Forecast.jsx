import { useState, useEffect } from 'react'
import { TrendingUp, Lightbulb, BarChart3, Database, Target } from 'lucide-react'
import { ComposedChart, Line, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ReferenceLine } from 'recharts'
import { useFetch, fmt, fmtPct, fmtDate } from '../utils'
import { Card, ErrorBanner, Loading, Empty } from '../components/ui'
import { useChartTheme } from '../chartTheme'

const HORIZONS = { week: [4, 8, 12, 16, 26], month: [3, 6, 12, 18, 24] }
const fmtMonth = (iso, long = true) =>
  new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' })

export default function Forecast() {
  const lanes = useFetch('/forecast/lanes')
  const { GRID, AXIS, TOOLTIP, LEGEND, REF_LINE, SERIES } = useChartTheme()
  const [lane, setLane] = useState('')
  const [horizon, setHorizon] = useState(12)

  useEffect(() => {
    if (!lane && lanes.data?.length) setLane(lanes.data[0].lane)
  }, [lanes.data, lane])

  const spec = lanes.data?.find((l) => l.lane === lane)
  const freq = spec?.freq || 'week'
  const monthly = freq === 'month'
  const unitWord = monthly ? 'month' : 'week'
  const fmtPeriod = (w) => (monthly ? fmtMonth(w) : fmtDate(w, false))

  function pickLane(next) {
    const nextFreq = lanes.data?.find((l) => l.lane === next)?.freq || 'week'
    if (!HORIZONS[nextFreq].includes(horizon)) setHorizon(12)
    setLane(next)
  }

  const fc = useFetch('/forecast/demand', { params: { lane, weeks: horizon }, skip: !lane })
  const d = fc.data && fc.data.lane === lane ? fc.data : null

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
  const laneLabel = spec?.label || lane
  const real = (lanes.data || []).filter((l) => l.kind === 'real')
  const sim = (lanes.data || []).filter((l) => l.kind !== 'real')
  const m = d?.metrics

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Container demand forecast</h1>
          <p>Real monthly container volumes from the ports of Los Angeles and Long Beach, plus simulated weekly trade lanes. Plan capacity and empty-container repositioning ahead of time.</p>
        </div>
        <div className="row">
          <select className="select" style={{ width: 300 }} value={lane} onChange={(e) => pickLane(e.target.value)} disabled={!lanes.data?.length}>
            {!lanes.data?.length && <option value="">{lanes.loading ? 'Loading series…' : 'No series'}</option>}
            {!!real.length && (
              <optgroup label="Real data · monthly port volumes">
                {real.map((l) => <option key={l.lane} value={l.lane}>{l.label}</option>)}
              </optgroup>
            )}
            {!!sim.length && (
              <optgroup label="Simulated · weekly trade lanes">
                {sim.map((l) => <option key={l.lane} value={l.lane}>{l.label} ({l.lane})</option>)}
              </optgroup>
            )}
          </select>
          <select className="select" style={{ width: 130 }} value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
            {HORIZONS[freq].map((w) => <option key={w} value={w}>{w} {unitWord}s</option>)}
          </select>
        </div>
      </div>
      <ErrorBanner error={lanes.error || fc.error} onRetry={() => { lanes.reload(); fc.reload() }} />

      {d && (
        <div className={`banner ${d.kind === 'real' ? 'banner-ok' : 'banner-info'} small`}>
          <Database size={15} />
          {d.kind === 'real'
            ? <span><b>Real data:</b> {d.source}. {m?.months_of_data} months, latest {fmtMonth(d.last_actual)}. Latest months may be preliminary.</span>
            : <span><b>Simulated data:</b> weekly lane demand generated with realistic trend and seasonality (no public weekly lane data exists).</span>}
        </div>
      )}

      <div className="kpis">
        <div className="card kpi"><div className="kpi-icon tint-teal"><BarChart3 size={20} /></div><div><div className="kpi-label">Forecast total</div><div className="kpi-value">{fmt(total)}</div><div className="kpi-sub">TEU over {horizon} {unitWord}s</div></div></div>
        <div className="card kpi"><div className="kpi-icon tint-blue"><TrendingUp size={20} /></div><div><div className="kpi-label">Avg {monthly ? 'monthly' : 'weekly'} demand</div><div className="kpi-value">{fmt(futAvg)}</div><div className="kpi-sub">vs {fmt(histAvg)} last 12 {unitWord}s</div></div></div>
        <div className="card kpi"><div className={`kpi-icon ${growth >= 0 ? 'tint-green' : 'tint-red'}`}><TrendingUp size={20} /></div><div><div className="kpi-label">Trend</div><div className="kpi-value">{growth == null ? '—' : `${growth >= 0 ? '+' : ''}${fmtPct(growth)}`}</div><div className="kpi-sub">forecast vs recent actuals</div></div></div>
        <div className="card kpi"><div className="kpi-icon tint-violet"><Target size={20} /></div><div><div className="kpi-label">Model error (MAPE)</div><div className="kpi-value">{m?.mape != null ? fmtPct(m.mape) : '—'}</div><div className="kpi-sub">{m?.baseline_mape != null ? `baseline ${fmtPct(m.baseline_mape)} (${m.baseline})` : `on last ${m?.holdout_weeks ?? 12} ${unitWord}s`}</div></div></div>
      </div>

      <div className="grid grid-main-side">
        <Card title={`${laneLabel} · ${d?.unit || (monthly ? 'TEU/month' : 'TEU/week')}`} icon={TrendingUp} actions={m?.model && <span className="badge b-violet">{m.model}</span>}>
          {fc.loading && !d ? <Loading /> : !chart.length ? <Empty>Select a series to view the forecast</Empty> : (
            <ResponsiveContainer width="100%" height={380}>
              <ComposedChart data={chart} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="week" {...AXIS} tickFormatter={(w) => (monthly ? fmtMonth(w, false) : fmtDate(w, false).replace(/,? \d{4}$/, ''))} minTickGap={30} />
                <YAxis {...AXIS} axisLine={false} tickFormatter={(v) => fmt(v)} domain={['auto', 'auto']} />
                <Tooltip
                  {...TOOLTIP}
                  labelFormatter={(w) => (monthly ? fmtMonth(w) : `Week of ${fmtDate(w, false)}`)}
                  formatter={(v, n) => Array.isArray(v) ? [`${fmt(v[0])} – ${fmt(v[1])}`, '95% interval'] : [fmt(v), n]}
                />
                <Legend {...LEGEND} />
                <Area dataKey="band" name="Confidence band" stroke="none" fill={SERIES.violet} fillOpacity={0.12} isAnimationActive={false} />
                <Area dataKey="actual" name={d?.kind === 'real' ? 'Actual TEU (real)' : 'Actual TEU'} stroke={SERIES.accent} strokeWidth={2} fill={SERIES.accent} fillOpacity={0.08} dot={false} isAnimationActive={false} />
                <Line dataKey="forecast" name="Forecast TEU" stroke={SERIES.violet} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 2, fill: SERIES.violet, strokeWidth: 0 }} isAnimationActive={false} />
                {lastHist && <ReferenceLine x={lastHist.week} stroke={REF_LINE} strokeDasharray="3 3" label={{ value: monthly ? 'Latest data' : 'Today', fontSize: 11, fill: SERIES.muted, position: 'insideTopLeft' }} />}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </Card>

        <div className="stack">
          <Card title="Recommendation" icon={Lightbulb}>
            {d?.recommendation
              ? <div style={{ lineHeight: 1.65 }}>{d.recommendation}</div>
              : <div className="faint small">{fc.loading ? 'Generating…' : 'No recommendation available.'}</div>}
            {peak && <div className="stat-box mt"><div className="k">Peak {unitWord}</div><div className="v">{fmtPeriod(peak.week)} · {fmt(peak.teu)} TEU</div></div>}
          </Card>
          <Card title="Forecast table" icon={BarChart3} noBody>
            {!fut.length ? <Empty>—</Empty> : (
              <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}>
                <table className="table">
                  <thead><tr><th>{monthly ? 'Month' : 'Week'}</th><th className="num">TEU</th><th className="num">Range</th></tr></thead>
                  <tbody>
                    {fut.map((f) => (
                      <tr key={f.week}><td>{fmtPeriod(f.week)}</td><td className="num"><b>{fmt(f.teu)}</b></td><td className="num faint">{fmt(f.lower)} – {fmt(f.upper)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>

      {d?.holdout?.length > 0 && (
        <Card title="Backtest on real data · last 12 months hidden from the model" icon={Target} className="mt">
          <p className="small faint" style={{ marginTop: 0 }}>
            The model was trained without these {d.holdout.length} months, then asked to forecast them. Average error {fmtPct(m.mape)};
            the simple “{m.baseline}” rule scores {fmtPct(m.baseline_mape)}.
          </p>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={d.holdout} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="week" {...AXIS} tickFormatter={(w) => fmtMonth(w, false)} />
              <YAxis {...AXIS} axisLine={false} tickFormatter={(v) => fmt(v)} domain={['auto', 'auto']} />
              <Tooltip {...TOOLTIP} labelFormatter={(w) => fmtMonth(w)} formatter={(v, n) => [fmt(v), n]} />
              <Legend {...LEGEND} />
              <Line dataKey="actual" name="What really happened" stroke={SERIES.accent} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
              <Line dataKey="predicted" name="Model forecast" stroke={SERIES.violet} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 2 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
      )}
    </>
  )
}

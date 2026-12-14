import { useState, useEffect, useRef } from 'react'
import { Brain, Clock, Gauge, Sparkles, CalendarClock, RotateCcw, SlidersHorizontal, CloudSun, FlaskConical } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell, ReferenceLine } from 'recharts'
import api from '../api'
import { useFetch, fmt, fmtDate, RISK_COLORS } from '../utils'
import { Card, ErrorBanner, Loading, Empty, RiskBadge, PortSelect } from '../components/ui'
import { useChartTheme } from '../chartTheme'
import RealValidation from '../components/RealValidation'
import RealReplay from '../components/RealReplay'
import '../insights.css'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WHATIF_KEYS = ['weather_severity', 'origin_congestion', 'dest_congestion', 'speed_kn', 'departure_date']

/** Same day-of-month in the chosen month (this year, or next year if that month is already past). */
function withMonth(iso, month) {
  const d = new Date(iso + 'T00:00:00Z')
  const y = month < today.getMonth() + 1 ? today.getFullYear() + 1 : today.getFullYear()
  const day = Math.min(d.getUTCDate(), new Date(Date.UTC(y, month, 0)).getUTCDate())
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function buildBody(f, auto) {
  const body = {
    origin: f.origin, destination: f.destination, vessel_type: f.vessel_type,
    teu_capacity: Number(f.teu_capacity), vessel_age_years: Number(f.vessel_age_years),
    departure_date: f.departure_date, speed_kn: Number(f.speed_kn), route_via: f.route_via,
  }
  for (const k of ['weather_severity', 'origin_congestion', 'dest_congestion']) if (!auto[k]) body[k] = f[k]
  return body
}

const signed = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v), d)}`

const today = new Date()
const plus = (d) => { const x = new Date(today); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10) }

function Slider({ label, value, onChange, hint, auto, onAuto }) {
  return (
    <div className="field">
      <div className="row-between">
        <label>{label}</label>
        <label className="small row" style={{ gap: 5, fontWeight: 500, cursor: 'pointer' }}>
          <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} /> auto
        </label>
      </div>
      <div className="range-row">
        <input type="range" min="0" max="1" step="0.05" value={value} disabled={auto} onChange={(e) => onChange(Number(e.target.value))} />
        <span className="range-val">{auto ? 'auto' : `${Math.round(value * 100)}%`}</span>
      </div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  )
}

function ScenarioModel() {
  const ports = useFetch('/ports')
  const info = useFetch('/predict/model-info')
  const { GRID, AXIS, BAR_TOOLTIP, REF_LINE, SERIES, axisTick } = useChartTheme()
  const [f, setF] = useState({
    origin: 'INNSA', destination: 'NLRTM', vessel_type: 'container', teu_capacity: 14000, vessel_age_years: 8,
    departure_date: plus(5), speed_kn: 17, route_via: 'auto',
    weather_severity: 0.4, origin_congestion: 0.5, dest_congestion: 0.3,
  })
  const [auto, setAuto] = useState({ weather_severity: true, origin_congestion: true, dest_congestion: true })
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k) => (v) => setF((prev) => ({ ...prev, [k]: v?.target ? v.target.value : v }))
  // what-if mode: the latest manual prediction is the baseline; what-if inputs re-predict live (debounced)
  const [baseline, setBaseline] = useState(null) // { res, f, auto }
  const [live, setLive] = useState(false)
  const reqId = useRef(0)
  const skipNext = useRef(false)

  async function predict(e) {
    e?.preventDefault()
    const id = ++reqId.current
    setBusy(true); setErr(null)
    try {
      const { data } = await api.post('/predict/delay', buildBody(f, auto))
      if (id !== reqId.current) return
      setRes(data)
      setBaseline({ res: data, f, auto })
      skipNext.current = true
    } catch (e2) { if (id === reqId.current) setErr(e2) } finally { if (id === reqId.current) setBusy(false) }
  }

  const whatIfKey = JSON.stringify([WHATIF_KEYS.map((k) => f[k]), auto])
  useEffect(() => {
    if (!baseline) return
    if (skipNext.current) { skipNext.current = false; return }
    const t = setTimeout(async () => {
      const id = ++reqId.current
      setLive(true); setErr(null)
      try {
        // non-what-if fields stay at the baseline values so the delta isolates the what-if change
        const body = buildBody({ ...baseline.f, ...Object.fromEntries(WHATIF_KEYS.map((k) => [k, f[k]])) }, auto)
        const { data } = await api.post('/predict/delay', body)
        if (id === reqId.current) setRes(data)
      } catch (e2) { if (id === reqId.current) setErr(e2) } finally { if (id === reqId.current) setLive(false) }
    }, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whatIfKey])

  function resetBaseline() {
    if (!baseline) return
    reqId.current++
    skipNext.current = true
    setF(baseline.f); setAuto(baseline.auto); setRes(baseline.res); setLive(false)
  }

  const delta = baseline && res && res !== baseline.res ? res.predicted_delay_h - baseline.res.predicted_delay_h : null
  const changed = !!baseline && (WHATIF_KEYS.some((k) => f[k] !== baseline.f[k]) || JSON.stringify(auto) !== JSON.stringify(baseline.auto))
  const hasIv = res && res.interval_low_h != null

  const contrib = (res?.contributions || [])
    .map((c) => ({ ...c, name: c.label || c.feature }))
    .sort((a, b) => Math.abs(b.impact_h) - Math.abs(a.impact_h))
  const fi = (info.data?.feature_importance || []).map((x) => ({ ...x, name: x.label || x.feature })).slice(0, 10)
  const m = info.data?.metrics

  return (
    <>
      <div className="banner" style={{ marginBottom: 14 }}>
        <FlaskConical size={16} />
        <span><b>Scenario model (what-if planning).</b> Trained on {fmt(info.data?.trained_on || 19200)} <b>simulated</b> ocean voyages whose delays follow published drivers
          (port congestion, monsoon, winter storms, canal queues, Red Sea). Use it to compare scenarios; its accuracy on real ocean voyages is not measured.
          The accuracy claims of this project come from the <b>real-data model</b> tab. Weather comes from the <b>live Open-Meteo forecast</b> along the route when departure is within 14 days.</span>
      </div>
      <ErrorBanner error={ports.error || info.error} onRetry={() => { ports.reload(); info.reload() }} />

      <div className="grid grid-side-main">
        <Card title="Voyage parameters" icon={Gauge}>
          <form className="form" onSubmit={predict}>
            <div className="field"><label>Port of loading</label><PortSelect ports={ports.data} value={f.origin} onChange={set('origin')} /></div>
            <div className="field"><label>Port of discharge</label><PortSelect ports={ports.data} value={f.destination} onChange={set('destination')} /></div>
            <div className="form-row">
              <div className="field">
                <label>Vessel type</label>
                <select className="select" value={f.vessel_type} onChange={set('vessel_type')}>
                  <option value="container">Container</option><option value="bulk">Bulk carrier</option>
                  <option value="tanker">Tanker</option><option value="reefer">Reefer</option><option value="roro">Ro-Ro</option>
                </select>
              </div>
              <div className="field">
                <label>Route via</label>
                <select className="select" value={f.route_via} onChange={set('route_via')}>
                  <option value="auto">Auto (shortest)</option><option value="suez">Suez Canal</option>
                  <option value="cape">Cape of Good Hope</option><option value="panama">Panama Canal</option>
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="field"><label>Capacity (TEU)</label><input className="input" type="number" min="500" step="500" value={f.teu_capacity} onChange={set('teu_capacity')} /></div>
              <div className="field"><label>Vessel age (yrs)</label><input className="input" type="number" min="0" max="40" value={f.vessel_age_years} onChange={set('vessel_age_years')} /></div>
            </div>
            <div className="form-row">
              <div className="field"><label>Departure date</label><input className="input" type="date" value={f.departure_date} onChange={set('departure_date')} /></div>
              <div className="field">
                <label>Departure month</label>
                <select className="select" value={Number(f.departure_date.slice(5, 7))} onChange={(e) => set('departure_date')(withMonth(f.departure_date, Number(e.target.value)))}>
                  {MONTHS.map((mo, i) => <option key={mo} value={i + 1}>{mo}</option>)}
                </select>
              </div>
            </div>
            <div className="field">
              <label>Service speed</label>
              <div className="range-row">
                <input type="range" min="10" max="24" step="0.5" value={f.speed_kn} onChange={(e) => set('speed_kn')(Number(e.target.value))} aria-label="Service speed in knots" />
                <span className="range-val">{fmt(f.speed_kn, 1)} kn</span>
              </div>
            </div>
            <Slider label="Weather severity" value={f.weather_severity} onChange={set('weather_severity')} auto={auto.weather_severity} onAuto={(v) => setAuto({ ...auto, weather_severity: v })} hint="Auto = live wave forecast along the route (departure within 14 days), otherwise the seasonal average" />
            <Slider label="Origin port congestion" value={f.origin_congestion} onChange={set('origin_congestion')} auto={auto.origin_congestion} onAuto={(v) => setAuto({ ...auto, origin_congestion: v })} />
            <Slider label="Destination port congestion" value={f.dest_congestion} onChange={set('dest_congestion')} auto={auto.dest_congestion} onAuto={(v) => setAuto({ ...auto, dest_congestion: v })} hint="Auto = live congestion index from port data" />
            {baseline && <div className="hint ins-whatif-hint"><SlidersHorizontal size={13} /> What-if mode: weather, congestion, speed and date changes re-predict automatically.</div>}
            <button className="btn btn-primary btn-block" disabled={busy || !f.origin || !f.destination || f.origin === f.destination}>
              {busy ? <span className="spinner" /> : <Sparkles size={16} />} Predict delay
            </button>
          </form>
        </Card>

        <div className="stack">
          <ErrorBanner error={err} />
          <Card title="Prediction" icon={Clock} actions={baseline && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetBaseline} disabled={!changed}>
              <RotateCcw size={14} /> Reset to baseline
            </button>
          )}>
            {!res ? <Empty icon={Brain}>Set the voyage parameters and click <b>Predict delay</b>.</Empty> : (
              <div className="stack" style={{ gap: 16 }}>
                <div className="row-between wrap">
                  <div>
                    <div className="label">Predicted arrival delay</div>
                    <div style={{ marginTop: 6 }}>
                      <span className="hero-num" style={{ color: RISK_COLORS[res.delay_risk] }}>{res.predicted_delay_h >= 0 ? '+' : ''}{fmt(res.predicted_delay_h, 1)}</span>
                      <span className="hero-unit">hours</span>
                      {live && <span className="spinner ins-live-spin" aria-label="Updating" />}
                    </div>
                    {hasIv && (
                      <div className="ins-range" title={`${res.interval_level}% prediction interval (split conformal)`}>
                        likely <b>{fmt(res.interval_low_h, 0)}–{fmt(res.interval_high_h, 0)} h</b> <span className="muted">({res.interval_level}% interval)</span>
                      </div>
                    )}
                    {delta != null && (
                      <div className={`ins-delta ${delta > 0.05 ? 'up' : delta < -0.05 ? 'down' : ''}`} aria-live="polite">
                        {signed(delta)} h vs baseline <span className="muted">(baseline {signed(baseline.res.predicted_delay_h)} h)</span>
                      </div>
                    )}
                  </div>
                  <RiskBadge risk={res.delay_risk} />
                </div>
                <div className="grid grid-4" style={{ gap: 10 }}>
                  <div className="stat-box"><div className="k">Distance</div><div className="v">{fmt(res.distance_nm)} nm</div></div>
                  <div className="stat-box"><div className="k">Scheduled transit</div><div className="v">{fmt(res.scheduled_transit_days, 1)} days</div></div>
                  <div className="stat-box"><div className="k">Route</div><div className="v" style={{ textTransform: 'capitalize' }}>{res.route_via}</div></div>
                  <div className="stat-box"><div className="k">Delay vs transit</div><div className="v">{fmt((res.predicted_delay_h / 24 / (res.scheduled_transit_days || 1)) * 100, 1)}%</div></div>
                </div>
                <div className="grid grid-2" style={{ gap: 10 }}>
                  <div className="stat-box row" style={{ gap: 12 }}><CalendarClock size={20} style={{ color: 'var(--text-3)' }} strokeWidth={1.6} /><div><div className="k">ETA scheduled</div><div className="v">{fmtDate(res.eta_scheduled)}</div></div></div>
                  <div className="stat-box row" style={{ gap: 12 }}><CalendarClock size={20} style={{ color: RISK_COLORS[res.delay_risk] }} strokeWidth={1.6} /><div><div className="k">ETA predicted (AI)</div><div className="v" style={{ color: RISK_COLORS[res.delay_risk] }}>{fmtDate(res.eta_predicted)}</div>{hasIv && <div className="small muted">likely {fmtDate(res.eta_interval_low)} – {fmtDate(res.eta_interval_high)}</div>}</div></div>
                </div>
                {res.inputs_used && (
                  <div className="stat-box row" style={{ gap: 12, alignItems: 'flex-start' }}>
                    <CloudSun size={20} style={{ color: 'var(--text-3)', flexShrink: 0 }} strokeWidth={1.6} />
                    <div>
                      <div className="k">Weather input: {fmt(res.inputs_used.weather_severity * 100, 0)}% severity · {res.inputs_used.weather_source}</div>
                      {res.inputs_used.live_weather && (
                        <div className="small muted">
                          Forecast along the route: highest waves {fmt(res.inputs_used.live_weather.max_wave_m, 1)} m ({res.inputs_used.live_weather.worst_sea}),
                          mean {fmt(res.inputs_used.live_weather.mean_wave_m, 1)} m, strongest wind {fmt(res.inputs_used.live_weather.max_wind_kn, 0)} kn.
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {contrib.length > 0 && (
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Why? — contribution of each factor (hours)</div>
                    <ResponsiveContainer width="100%" height={Math.max(180, contrib.length * 32)}>
                      <BarChart data={contrib} layout="vertical" margin={{ top: 4, right: 24, left: 10, bottom: 4 }}>
                        <CartesianGrid {...GRID} horizontal={false} />
                        <XAxis type="number" {...AXIS} />
                        <YAxis type="category" dataKey="name" width={170} {...AXIS} tick={axisTick({ fill: SERIES.text, fontSize: 11.5 })} axisLine={false} />
                        <Tooltip {...BAR_TOOLTIP} formatter={(v) => [`${v > 0 ? '+' : ''}${fmt(v, 1)} h`, 'Impact']} />
                        <ReferenceLine x={0} stroke={REF_LINE} />
                        <Bar dataKey="impact_h" radius={4} maxBarSize={18}>
                          {contrib.map((c, i) => <Cell key={i} fill={c.impact_h >= 0 ? SERIES.coral : SERIES.emerald} fillOpacity={0.8} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card title="Scenario model fit (on its own simulated test set)" icon={Brain} actions={info.data && <span className="badge b-violet">{info.data.model}</span>}>
            {info.loading && !info.data ? <Loading /> : !info.data ? <Empty>Model info unavailable</Empty> : (
              <div className="grid grid-2" style={{ alignItems: 'start' }}>
                <div className="stack" style={{ gap: 10 }}>
                  <div className="grid grid-2" style={{ gap: 10 }}>
                    <div className="stat-box"><div className="k">MAE</div><div className="v">{fmt(m?.mae_h, 2)} h</div></div>
                    <div className="stat-box"><div className="k">RMSE</div><div className="v">{fmt(m?.rmse_h, 2)} h</div></div>
                    <div className="stat-box"><div className="k">R² score</div><div className="v">{fmt(m?.r2, 3)}</div></div>
                    <div className="stat-box"><div className="k">Baseline MAE</div><div className="v">{fmt(m?.baseline_mae_h, 2)} h</div></div>
                    {info.data.interval_coverage_pct != null && <>
                      <div className="stat-box"><div className="k">{info.data.interval_level}% interval coverage</div><div className="v">{fmt(info.data.interval_coverage_pct, 1)}%</div></div>
                      <div className="stat-box"><div className="k">Avg interval width</div><div className="v">{fmt(info.data.interval_avg_width_h, 1)} h</div></div>
                    </>}
                  </div>
                  {info.data.intervals && (
                    <div className="small muted">
                      Ranges use <b>split conformal prediction</b>: absolute errors on {fmt(info.data.intervals.calibration_size)} held-out calibration voyages, per risk band
                      (half-width {['low', 'medium', 'high'].map((b) => `${b} ±${fmt(info.data.intervals.levels[String(info.data.interval_level)].bands[b].half_width_h, 1)} h`).join(', ')}).
                      Coverage measured on the test split.
                    </div>
                  )}
                  <div className="small muted">
                    Trained on <b>{fmt(info.data.trained_on)}</b> voyages{info.data.trained_at ? ` · ${fmtDate(info.data.trained_at)}` : ''}.
                    {m?.baseline_mae_h && m?.mae_h ? <> Error is <b>{fmt((1 - m.mae_h / m.baseline_mae_h) * 100)}% lower</b> than a historical-average baseline.</> : null}
                  </div>
                </div>
                <div>
                  <div className="label" style={{ marginBottom: 6 }}>Feature importance</div>
                  <ResponsiveContainer width="100%" height={Math.max(200, fi.length * 26)}>
                    <BarChart data={fi} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="name" width={150} {...AXIS} tick={axisTick({ fill: SERIES.text })} axisLine={false} />
                      <Tooltip {...BAR_TOOLTIP} formatter={(v) => [fmt(v, 3), 'Importance']} />
                      <Bar dataKey="importance" fill={SERIES.accent} fillOpacity={0.85} radius={3} maxBarSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

export default function Predict() {
  const [mode, setMode] = useState('real')
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Delay & ETA prediction</h1>
          <p>{mode === 'real'
            ? 'XGBoost trained and tested on REAL AIS ship-tracking data: predicts the hours until a ship really arrives, compared with two baselines.'
            : 'What-if planner for ocean voyages: XGBoost scenario model with per-factor explanations, conformal ranges and live route weather.'}</p>
        </div>
        <div className="tabs">
          <button className={`tab ${mode === 'real' ? 'active' : ''}`} onClick={() => setMode('real')}>Real-data ETA model</button>
          <button className={`tab ${mode === 'scenario' ? 'active' : ''}`} onClick={() => setMode('scenario')}>Ocean voyage scenarios</button>
        </div>
      </div>
      {mode === 'real'
        ? <div className="stack" style={{ gap: 18 }}><RealValidation /><RealReplay /></div>
        : <ScenarioModel />}
    </>
  )
}

import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Ship, Navigation, Package, X, Radio, Waves, Wind, Satellite } from 'lucide-react'
import api from '../api'
import { useFetch, fmt, fmtDate, RISK_COLORS } from '../utils'
import { Card, ErrorBanner, Loading, Empty, RiskBadge, StatusPill } from '../components/ui'
import WorldMap from '../components/WorldMap'
import { useChartTheme } from '../chartTheme'

function SimFleet() {
  const vessels = useFetch('/vessels', { interval: 10000 })
  const ports = useFetch('/ports')
  const [selId, setSelId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailErr, setDetailErr] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const { RISK, SERIES } = useChartTheme()

  useEffect(() => {
    if (!selId) { setDetail(null); return }
    let alive = true
    setDetailLoading(true); setDetailErr(null)
    api.get(`/vessels/${selId}`)
      .then((r) => { if (alive) setDetail(r.data) })
      .catch((e) => { if (alive) setDetailErr(e) })
      .finally(() => { if (alive) setDetailLoading(false) })
    return () => { alive = false }
  }, [selId])

  const list = vessels.data || []
  const live = list.find((v) => v.id === selId)
  const sel = detail ? { ...detail, ...(live || {}) } : live
  const routes = detail?.route?.length ? [{ path: detail.route, color: RISK[sel?.delay_risk] || SERIES.accent, weight: 2.5, dash: '8 6' }] : []

  return (
    <>
      <div className="row-between wrap" style={{ marginBottom: 12 }}>
        <span className="small muted">Simulated voyages between real ports, with AI-predicted ETAs and delays. Click a vessel to see its route and cargo.</span>
        <span className="badge b-gray">{list.length} vessels · refresh 10s</span>
      </div>
      <ErrorBanner error={vessels.error} onRetry={vessels.reload} />

      <div className="grid grid-main-side">
        <Card title="Vessel positions" icon={Navigation} className="map-card" noBody>
          <WorldMap
            vessels={list} ports={ports.data || []} routes={routes}
            selectedVesselId={selId} onVesselClick={(v) => setSelId(v.id)}
            height={500} fitTo={routes.length ? [detail.route] : undefined}
            highlightPorts={sel ? [sel.origin, sel.destination] : []}
          />
        </Card>

        <Card
          title={sel ? sel.name : 'Vessel details'} icon={Ship}
          actions={sel && <button className="icon-btn" onClick={() => setSelId(null)}><X size={16} /></button>}
        >
          {!selId ? <Empty icon={Ship}>Select a vessel on the map or in the table</Empty> :
            detailLoading && !detail ? <Loading /> :
              detailErr ? <ErrorBanner error={detailErr} /> : sel && (
                <div className="stack" style={{ gap: 14 }}>
                  <div className="row wrap"><StatusPill status={sel.status} /><RiskBadge risk={sel.delay_risk} /><span className="badge b-gray">{sel.type}</span></div>
                  <dl className="dl">
                    <dt>IMO</dt><dd className="mono">{sel.imo}</dd>
                    <dt>Capacity</dt><dd>{fmt(sel.teu_capacity)} TEU</dd>
                    <dt>Voyage</dt><dd>{sel.origin} → {sel.destination}</dd>
                    <dt>Position</dt><dd className="mono">{fmt(sel.lat, 3)}, {fmt(sel.lon, 3)}</dd>
                    <dt>Speed / hdg</dt><dd>{fmt(sel.speed_kn, 1)} kn · {fmt(sel.heading)}°</dd>
                    <dt>Departed</dt><dd>{fmtDate(sel.departed_at)}</dd>
                  </dl>
                  <div>
                    <div className="row-between small"><span className="muted">Voyage progress</span><b>{fmt((sel.progress || 0) * 100)}%</b></div>
                    <div style={{ height: 6, background: 'var(--surface-3)', borderRadius: 99, marginTop: 8, overflow: 'hidden' }}>
                      <div style={{ width: `${(sel.progress || 0) * 100}%`, height: '100%', background: 'var(--accent)', borderRadius: 99 }} />
                    </div>
                  </div>
                  <div className="grid grid-2" style={{ gap: 10 }}>
                    <div className="stat-box"><div className="k">ETA scheduled</div><div className="v" style={{ fontSize: 13 }}>{fmtDate(sel.eta_scheduled)}</div></div>
                    <div className="stat-box"><div className="k">ETA predicted (AI)</div><div className="v" style={{ fontSize: 13, color: RISK_COLORS[sel.delay_risk] }}>{fmtDate(sel.eta_predicted)}</div></div>
                  </div>
                  <div className="stat-box row-between">
                    <div className="k">Predicted delay</div>
                    <div className="v" style={{ color: RISK_COLORS[sel.delay_risk] }}>+{fmt(sel.predicted_delay_h, 1)} h</div>
                  </div>
                  <div>
                    <div className="label row" style={{ gap: 6, marginBottom: 8 }}><Package size={14} /> Shipments on board</div>
                    {!detail?.shipments?.length ? <div className="small faint">No shipments booked on this vessel.</div> : (
                      <div className="stack" style={{ gap: 6 }}>
                        {detail.shipments.map((s) => (
                          <Link key={s.id} to={`/shipments/${s.id}`} className="stat-box row-between" style={{ color: 'inherit' }}>
                            <div><div style={{ fontWeight: 600, fontSize: 13 }}>{s.ebl_number}</div><div className="small muted">{s.cargo} · {s.container_no}</div></div>
                            <StatusPill status={s.status} />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
        </Card>
      </div>

      <Card title="All vessels" icon={Ship} className="mt" noBody>
        {vessels.loading && !vessels.data ? <Loading /> : !list.length ? <Empty>No vessels</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr>
                <th>Vessel</th><th>Type</th><th>Route</th><th>Status</th><th className="num">Speed</th>
                <th className="num">Progress</th><th>ETA predicted</th><th className="num">Delay</th><th>Risk</th>
              </tr></thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.id} className={`clickable ${v.id === selId ? 'selected' : ''}`} onClick={() => setSelId(v.id)}>
                    <td><b>{v.name}</b><div className="small faint mono">IMO {v.imo}</div></td>
                    <td style={{ textTransform: 'capitalize' }}>{v.type}</td>
                    <td>{v.origin} → {v.destination}</td>
                    <td><StatusPill status={v.status} /></td>
                    <td className="num">{fmt(v.speed_kn, 1)} kn</td>
                    <td className="num">{fmt((v.progress || 0) * 100)}%</td>
                    <td>{fmtDate(v.eta_predicted)}</td>
                    <td className="num" style={{ color: RISK_COLORS[v.delay_risk], fontWeight: 600 }}>+{fmt(v.predicted_delay_h, 1)} h</td>
                    <td><RiskBadge risk={v.delay_risk} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

const ago = (s) => (s == null ? '—' : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`)

function SeaState({ lat, lon }) {
  const sea = useFetch(lat == null ? null : '/live/sea-state', { params: { lat, lon } })
  if (lat == null) return null
  if (sea.loading && !sea.data) return <Loading label="Fetching live sea state…" />
  if (sea.error) return <ErrorBanner error={sea.error} />
  const s = sea.data
  if (!s) return null
  return (
    <div>
      <div className="label row" style={{ gap: 6, marginBottom: 8 }}><Waves size={14} /> Live sea state here · {s.sea_condition}</div>
      <div className="grid grid-2" style={{ gap: 10 }}>
        <div className="stat-box"><div className="k">Waves</div><div className="v" style={{ fontSize: 14 }}>{s.wave_height_m == null ? '—' : `${fmt(s.wave_height_m, 1)} m · ${fmt(s.wave_period_s, 0)} s`}</div></div>
        <div className="stat-box"><div className="k">Wind</div><div className="v" style={{ fontSize: 14 }}>{s.wind_kn == null ? '—' : `${fmt(s.wind_kn, 0)} kn from ${fmt(s.wind_direction_deg)}°`}</div></div>
        <div className="stat-box"><div className="k">Surface current</div><div className="v" style={{ fontSize: 14 }}>{s.current_kn == null ? '—' : `${fmt(s.current_kn, 1)} kn → ${fmt(s.current_direction_deg)}°`}</div></div>
        <div className="stat-box"><div className="k">Swell</div><div className="v" style={{ fontSize: 14 }}>{s.swell_height_m == null ? '—' : `${fmt(s.swell_height_m, 1)} m`}</div></div>
      </div>
      <div className="small faint" style={{ marginTop: 6 }}>{s.source?.licence} · model time {s.time} UTC</div>
    </div>
  )
}

function LiveFleet() {
  const [moving, setMoving] = useState(true)
  const [selId, setSelId] = useState(null)
  const live = useFetch('/live/ships', { interval: 30000, params: { moving_only: moving } })
  const d = live.data
  const ships = d?.ships || []
  const sel = ships.find((s) => s.id === selId)
  const cargo = ships.filter((s) => s.ship_type === 'Cargo' || s.ship_type === 'Tanker').length

  return (
    <>
      {d && (
        <div className="banner banner-ok small">
          <Satellite size={15} />
          <span>
            <b>Real live data:</b> positions broadcast by the ships themselves over AIS, received by {d.source?.name}.
            Coverage: {d.source?.coverage}. Refreshes every 30 s{d.stale ? ' · provider unreachable, showing last good data' : ''}. {d.source?.licence}.
          </span>
        </div>
      )}
      {live.error?.response?.status === 404 ? (
        <div className="banner banner-info small">
          <Radio size={15} />
          <span><b>The backend is running older code without live AIS.</b> Restart it: in the backend terminal press <code>Ctrl + C</code>, then run <code>uv run task dev</code>.</span>
        </div>
      ) : <ErrorBanner error={live.error} onRetry={live.reload} />}

      <div className="kpis">
        <div className="card kpi"><div className="kpi-icon tint-teal"><Ship size={20} /></div><div><div className="kpi-label">{moving ? 'Ships under way' : 'Ships reporting'}</div><div className="kpi-value">{d ? fmt(d.count) : '—'}</div><div className="kpi-sub">{d ? `${fmt(d.total_fresh)} reported in the last 30 min` : 'loading…'}</div></div></div>
        <div className="card kpi"><div className="kpi-icon tint-blue"><Package size={20} /></div><div><div className="kpi-label">Cargo ships & tankers</div><div className="kpi-value">{d ? fmt(cargo) : '—'}</div><div className="kpi-sub">in this view</div></div></div>
        <div className="card kpi"><div className="kpi-icon tint-green"><Radio size={20} /></div><div><div className="kpi-label">Feed updated</div><div className="kpi-value" style={{ fontSize: 18 }}>{d?.data_updated ? fmtDate(d.data_updated) : '—'}</div><div className="kpi-sub">Digitraffic AIS</div></div></div>
        <div className="card kpi"><div className="kpi-icon tint-violet"><Wind size={20} /></div><div><div className="kpi-label">Sea state</div><div className="kpi-value" style={{ fontSize: 18 }}>Live</div><div className="kpi-sub">click a ship · Open-Meteo</div></div></div>
      </div>

      <div className="grid grid-main-side">
        <Card title="Live ship positions" icon={Navigation} className="map-card" noBody
          actions={<label className="row small" style={{ gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={!moving} onChange={(e) => setMoving(!e.target.checked)} /> include anchored / moored</label>}>
          {live.loading && !d ? <Loading label="Connecting to live AIS…" /> : (
            <WorldMap vessels={ships} showPorts={false} center={[60.6, 22.5]} zoom={5}
              selectedVesselId={selId} onVesselClick={(v) => setSelId(v.id)} height={500} />
          )}
        </Card>

        <Card title={sel ? sel.name : 'Ship details'} icon={Ship}
          actions={sel && <button className="icon-btn" onClick={() => setSelId(null)}><X size={16} /></button>}>
          {!sel ? <Empty icon={Ship}>Select a real ship on the map or in the table</Empty> : (
            <div className="stack" style={{ gap: 14 }}>
              <div className="row wrap"><span className="badge b-teal">LIVE AIS</span><span className="badge b-gray">{sel.ship_type}</span><span className="badge b-gray">{sel.nav_status}</span></div>
              <dl className="dl">
                <dt>MMSI</dt><dd className="mono">{sel.mmsi}</dd>
                <dt>IMO</dt><dd className="mono">{sel.imo || '—'}</dd>
                <dt>Call sign</dt><dd className="mono">{sel.call_sign || '—'}</dd>
                <dt>Destination</dt><dd>{sel.destination || '—'}</dd>
                <dt>Position</dt><dd className="mono">{fmt(sel.lat, 4)}, {fmt(sel.lon, 4)}</dd>
                <dt>Speed / hdg</dt><dd>{fmt(sel.speed_kn, 1)} kn · {fmt(sel.heading)}°</dd>
                <dt>Draught</dt><dd>{sel.draught_m ? `${fmt(sel.draught_m, 1)} m` : '—'}</dd>
                <dt>Last report</dt><dd>{ago(sel.age_s)}</dd>
              </dl>
              <SeaState lat={sel.lat} lon={sel.lon} />
            </div>
          )}
        </Card>
      </div>

      <Card title="Real ships" icon={Ship} className="mt" noBody>
        {!ships.length ? <Empty>{live.loading ? 'Loading…' : 'No ships in view'}</Empty> : (
          <div className="table-wrap" style={{ maxHeight: 440, overflowY: 'auto' }}>
            <table className="table">
              <thead><tr><th>Ship</th><th>Type</th><th>Status</th><th>Destination</th><th className="num">Speed</th><th className="num">Heading</th><th>Last report</th></tr></thead>
              <tbody>
                {ships.slice(0, 300).map((s) => (
                  <tr key={s.id} className={`clickable ${s.id === selId ? 'selected' : ''}`} onClick={() => setSelId(s.id)}>
                    <td><b>{s.name}</b><div className="small faint mono">MMSI {s.mmsi}{s.imo ? ` · IMO ${s.imo}` : ''}</div></td>
                    <td>{s.ship_type}</td>
                    <td>{s.nav_status}</td>
                    <td>{s.destination || '—'}</td>
                    <td className="num">{fmt(s.speed_kn, 1)} kn</td>
                    <td className="num">{fmt(s.heading)}°</td>
                    <td>{ago(s.age_s)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

export default function Fleet() {
  const [mode, setMode] = useState('live')
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Fleet tracking</h1>
          <p>{mode === 'live'
            ? 'Real ships, live: AIS positions from the open Digitraffic feed, with live sea conditions.'
            : 'Simulated voyages with AI-predicted ETAs and delays.'}</p>
        </div>
        <div className="tabs">
          <button className={`tab ${mode === 'live' ? 'active' : ''}`} onClick={() => setMode('live')}>Live AIS · real ships</button>
          <button className={`tab ${mode === 'sim' ? 'active' : ''}`} onClick={() => setMode('sim')}>Simulated voyages</button>
        </div>
      </div>
      {mode === 'live' ? <LiveFleet /> : <SimFleet />}
    </>
  )
}

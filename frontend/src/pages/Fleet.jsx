import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Ship, Navigation, Package, X } from 'lucide-react'
import api from '../api'
import { useFetch, fmt, fmtDate, RISK_COLORS } from '../utils'
import { Card, ErrorBanner, Loading, Empty, RiskBadge, StatusPill } from '../components/ui'
import WorldMap from '../components/WorldMap'
import { useChartTheme } from '../chartTheme'

export default function Fleet() {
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
      <div className="page-head">
        <div>
          <h1>Fleet tracking</h1>
          <p>AIS-style live positions. Click a vessel to see its planned route, ETA and cargo.</p>
        </div>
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

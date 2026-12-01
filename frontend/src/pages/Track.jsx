import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { MapContainer, CircleMarker, Polyline, Tooltip } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { Search, ArrowLeft, ShieldCheck, ShieldAlert, Ship, Anchor, MapPin, Clock } from 'lucide-react'
import api, { errorMessage } from '../api'
import { BrandLockup } from '../components/Ships'
import { ThemedTiles } from '../components/WorldMap'
import QrCode from '../components/QrCode'
import { fmtDate, STATUS_LABELS, SHIPMENT_STATUSES } from '../utils'
import '../features.css'

const LABELS = { ...STATUS_LABELS, document_uploaded: 'B/L document anchored' }
const label = (s) => LABELS[s] || String(s || '').replace(/_/g, ' ')

function SearchBox({ initial = '', compact = false }) {
  const [q, setQ] = useState(initial)
  const navigate = useNavigate()
  function submit(e) {
    e.preventDefault()
    const v = q.trim().toUpperCase()
    if (v) navigate(`/track/${encodeURIComponent(v)}`)
  }
  return (
    <form className={`trk-search${compact ? ' compact' : ''}`} onSubmit={submit} role="search">
      <Search size={18} className="trk-search-icon" />
      <input className="trk-input" value={q} onChange={(e) => setQ(e.target.value)} aria-label="eBL number"
        placeholder="Enter eBL number, e.g. LCAI-EBL-2026-0001" autoFocus={!compact} spellCheck={false} />
      <button className="btn btn-primary">Track</button>
    </form>
  )
}

function RouteMap({ d }) {
  const o = d.origin, t = d.destination, pos = d.voyage?.position
  if (o?.lat == null || t?.lat == null) return null
  const pts = [[o.lat, o.lon], [t.lat, t.lon]]
  if (pos) pts.push([pos.lat, pos.lon])
  return (
    <div className="trk-map">
      <MapContainer bounds={pts} boundsOptions={{ padding: [28, 28] }} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <ThemedTiles />
        <Polyline positions={[[o.lat, o.lon], [t.lat, t.lon]]} pathOptions={{ color: '#0F8183', weight: 2, dashArray: '6 6' }} />
        <CircleMarker center={[o.lat, o.lon]} radius={6} pathOptions={{ color: '#fff', weight: 2, fillColor: '#5C6A6F', fillOpacity: 1 }}>
          <Tooltip>{o.name}</Tooltip>
        </CircleMarker>
        <CircleMarker center={[t.lat, t.lon]} radius={6} pathOptions={{ color: '#fff', weight: 2, fillColor: '#0F8183', fillOpacity: 1 }}>
          <Tooltip>{t.name}</Tooltip>
        </CircleMarker>
        {pos && (
          <CircleMarker center={[pos.lat, pos.lon]} radius={8} pathOptions={{ color: '#fff', weight: 2, fillColor: '#E8833A', fillOpacity: 1 }}>
            <Tooltip permanent direction="top">{d.vessel_name}</Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  )
}

function Result({ ebl }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true); setErr(null); setD(null)
    api.get(`/track/${encodeURIComponent(ebl)}`)
      .then((r) => { if (alive) setD(r.data) })
      .catch((e) => { if (alive) setErr(e) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [ebl])

  if (loading) return <div className="trk-card trk-center"><span className="spinner" /> Looking up {ebl}…</div>
  if (err) {
    const nf = err?.response?.status === 404
    return (
      <div className="trk-card trk-center">
        <ShieldAlert size={28} style={{ color: 'var(--danger)' }} />
        <h2>{nf ? 'No shipment found' : 'Could not load tracking data'}</h2>
        <p className="muted">{nf ? <>We couldn&apos;t find an eBL numbered <b className="mono">{ebl}</b>. Check the number and try again.</> : errorMessage(err)}</p>
        <SearchBox initial={ebl} compact />
      </div>
    )
  }
  if (!d) return null

  const v = d.verification
  const stepIdx = SHIPMENT_STATUSES.indexOf(d.status)
  const progress = d.voyage?.progress ?? (d.status === 'delivered' ? 1 : stepIdx >= 0 ? stepIdx / (SHIPMENT_STATUSES.length - 1) : 0)
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100)
  const timeline = [...(d.timeline || [])].reverse()

  return (
    <div className="trk-result">
      <div className="trk-card">
        <div className="trk-top">
          <div>
            <div className="trk-eyebrow">Electronic Bill of Lading</div>
            <div className="trk-ebl mono">{d.ebl_number}</div>
            <div className="trk-status">{label(d.status)}</div>
            <div className="muted small">{d.cargo_type} cargo{d.vessel_name ? <> · <Ship size={13} style={{ verticalAlign: -2 }} /> {d.vessel_name}</> : null}</div>
          </div>
          <div className={`trk-badge ${v.valid ? 'ok' : 'bad'}`}>
            {v.valid ? <ShieldCheck size={22} /> : <ShieldAlert size={22} />}
            <div>
              <b>{v.valid ? 'Verified on blockchain' : 'Record mismatch'}</b>
              <div className="small">{v.events_valid}/{v.events_checked} custody events valid · {v.chain_mode}</div>
            </div>
          </div>
        </div>

        <div className="trk-route">
          <div className="trk-port"><Anchor size={14} /> <span>{d.origin.name}</span><small className="mono">{d.origin.code}</small></div>
          <div className="trk-line" aria-label={`Voyage progress ${pct}%`}>
            <div className="trk-line-fill" style={{ width: `${pct}%` }} />
            <div className="trk-ship" style={{ left: `${pct}%` }}><Ship size={18} /></div>
          </div>
          <div className="trk-port end"><MapPin size={14} /> <span>{d.destination.name}</span><small className="mono">{d.destination.code}</small></div>
        </div>

        <div className="trk-facts">
          <div><div className="k">Voyage progress</div><div className="v">{pct}%</div></div>
          <div><div className="k"><Clock size={12} /> ETA</div><div className="v">{d.status === 'delivered' ? 'Delivered' : d.voyage?.eta ? fmtDate(d.voyage.eta) : '—'}</div></div>
          <div><div className="k">Title holder</div><div className="v">{d.current_holder}</div></div>
        </div>
      </div>

      <div className="trk-grid">
        <div className="trk-card">
          <h3>Journey</h3>
          {!timeline.length ? <div className="faint small">No custody events yet — booked.</div> : (
            <ol className="trk-steps">
              {timeline.map((t, i) => (
                <li key={i} className={i === 0 ? 'current' : ''}>
                  <div className="trk-step-title">{label(t.event_type)}</div>
                  <div className="small muted">{t.location} · {fmtDate(t.timestamp)}</div>
                  <div className="small faint mono">block #{t.block_number ?? '—'} · tx {t.tx_short || '—'}</div>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="stack">
          <div className="trk-card" style={{ padding: 0, overflow: 'hidden' }}><RouteMap d={d} /></div>
          <div className="trk-card"><QrCode eblNumber={d.ebl_number} size={112} showLink={false} /></div>
        </div>
      </div>
    </div>
  )
}

export default function Track() {
  const { ebl } = useParams()
  return (
    <div className="trk-page">
      <header className="trk-header">
        <Link to="/track" aria-label="LogiChain tracking home"><BrandLockup size={32} /></Link>
        <Link to="/login" className="small muted">Partner sign-in</Link>
      </header>
      <main className={`trk-main${ebl ? '' : ' hero'}`}>
        {ebl ? (
          <>
            <Link to="/track" className="row small back-link trk-back"><ArrowLeft size={14} /> Back to search</Link>
            <Result ebl={ebl} />
          </>
        ) : (
          <div className="trk-hero">
            <div className="trk-eyebrow">Shipment tracking</div>
            <h1>Where is my cargo?</h1>
            <p className="muted">Track any LogiChain electronic Bill of Lading and check its custody record against the blockchain — no account needed.</p>
            <SearchBox />
          </div>
        )}
      </main>
    </div>
  )
}

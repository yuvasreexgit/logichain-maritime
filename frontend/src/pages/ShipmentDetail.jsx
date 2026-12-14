import { useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ShieldCheck, ShieldAlert, History, Send, ArrowRightLeft, Thermometer, FileText, Copy, ExternalLink } from 'lucide-react'
import { ComposedChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from 'recharts'
import { useChartTheme } from '../chartTheme'
import api from '../api'
import { useAuth } from '../auth'
import { useFetch, fmt, fmtDate, shortHash, STATUS_LABELS, SHIPMENT_STATUSES } from '../utils'
import { Card, ErrorBanner, Loading, StatusPill } from '../components/ui'
import VerifyStamp from '../components/Stamp'
import CustodyChain from '../components/CustodyChain'
import DocumentsCard from '../components/DocumentsCard'

const EVENT_LABELS = { ...STATUS_LABELS, document_uploaded: 'B/L document anchored' }

function Hash({ value, n = 8 }) {
  if (!value) return <span className="faint">—</span>
  return (
    <span className="mono" title={value} style={{ cursor: 'copy' }}
      onClick={() => { try { navigator.clipboard.writeText(value) } catch { /* ignore */ } }}>
      {shortHash(value, n)}
    </span>
  )
}

export default function ShipmentDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data: s, error, loading, reload } = useFetch(`/shipments/${id}`)

  const [ev, setEv] = useState({ event_type: '', location: '', notes: '' })
  const [evBusy, setEvBusy] = useState(false)
  const [evErr, setEvErr] = useState(null)
  const [toHolder, setToHolder] = useState('')
  const [trBusy, setTrBusy] = useState(false)
  const [trErr, setTrErr] = useState(null)
  const [verify, setVerify] = useState(null)
  const [vBusy, setVBusy] = useState(false)
  const [vErr, setVErr] = useState(null)
  const [stampN, setStampN] = useState(0) // re-keys the stamp so every verification thumps anew
  const { GRID, AXIS, TOOLTIP, SERIES, axisTick } = useChartTheme()

  const orgs = useFetch('/organisations')
  const [tampered, setTampered] = useState(false)
  const [tBusy, setTBusy] = useState(false)

  async function toggleTamper() {
    setTBusy(true); setVErr(null)
    try {
      await api.post(`/demo/${tampered ? 'restore' : 'tamper'}/${id}`)
      setTampered(!tampered)
      await reload(true)
      const { data } = await api.get(`/shipments/${id}/verify`); setVerify(data); setStampN((n) => n + 1)
    } catch (e2) { setVErr(e2) } finally { setTBusy(false) }
  }

  const requireLogin = () => { if (!user) { navigate(`/login?next=/shipments/${id}`); return true } return false }

  async function recordEvent(e) {
    e.preventDefault()
    if (requireLogin()) return
    setEvBusy(true); setEvErr(null)
    try {
      await api.post(`/shipments/${id}/events`, { event_type: ev.event_type, location: ev.location, notes: ev.notes || undefined })
      setEv({ event_type: '', location: '', notes: '' })
      setVerify(null)
      await reload(true)
    } catch (e2) { setEvErr(e2) } finally { setEvBusy(false) }
  }

  async function transfer(e) {
    e.preventDefault()
    if (requireLogin()) return
    setTrBusy(true); setTrErr(null)
    try {
      await api.post(`/shipments/${id}/transfer`, { to_holder: toHolder.trim() })
      setToHolder('')
      setVerify(null)
      await reload(true)
    } catch (e2) { setTrErr(e2) } finally { setTrBusy(false) }
  }

  async function runVerify() {
    setVBusy(true); setVErr(null)
    try { const { data } = await api.get(`/shipments/${id}/verify`); setVerify(data); setStampN((n) => n + 1) }
    catch (e2) { setVErr(e2) } finally { setVBusy(false) }
  }

  if (loading && !s) return <Loading label="Loading shipment…" />
  if (error && !s) return (<><Link to="/shipments" className="row small back-link" style={{ gap: 4, marginBottom: 14 }}><ArrowLeft size={14} /> All shipments</Link><ErrorBanner error={error} onRetry={reload} /></>)
  if (!s) return null

  // merge events + transfers into one chronological timeline
  const timeline = [
    ...(s.events || []).map((e) => ({ kind: 'event', ts: e.timestamp, ...e })),
    ...(s.transfers || []).map((t) => ({ kind: 'transfer', ts: t.timestamp, ...t })),
  ].sort((a, b) => new Date(b.ts) - new Date(a.ts))

  const temps = (s.temperature || []).map((t) => ({ ...t, label: fmtDate(t.ts) }))
  const lastBlock = timeline.reduce((m, t) => (t.block_number != null && t.block_number > (m ?? -1) ? t.block_number : m), null)
  const canTransfer = user && (user.role === 'admin' || user.organisation === s.current_holder)

  return (
    <>
      <Link to="/shipments" className="row small back-link" style={{ gap: 4, marginBottom: 14 }}><ArrowLeft size={14} /> All shipments</Link>
      <div className="page-head">
        <div>
          <h1 className="row" style={{ gap: 10 }}>{s.ebl_number} <StatusPill status={s.status} /></h1>
          <p>{s.cargo} · {s.container_no} · {s.origin} → {s.destination}{s.vessel_name ? ` on ${s.vessel_name}` : ''}</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {user?.role === 'admin' && (
            <button className="btn" onClick={toggleTamper} disabled={tBusy}
              title="Demo: edits the weight directly in the database (bypassing the blockchain) to show tamper detection">
              {tBusy ? <span className="spinner" /> : <ShieldAlert size={16} />} {tampered ? 'Restore DB record' : 'Simulate DB tampering'}
            </button>
          )}
          <button className="btn btn-dark" onClick={runVerify} disabled={vBusy}>
            {vBusy ? <span className="spinner" /> : <ShieldCheck size={16} />} Verify on blockchain
          </button>
        </div>
      </div>

      <ErrorBanner error={vErr} />
      {verify && (
        <div className={`banner ${verify.valid ? 'banner-ok' : 'banner-error'}`}>
          {verify.valid ? <ShieldCheck size={20} /> : <ShieldAlert size={20} />}
          <div>
            <b>{verify.valid ? 'Verified — records match the blockchain.' : 'Tampering detected — records do NOT match the blockchain.'}</b>
            <div className="small" style={{ marginTop: 3 }}>
              Document hash {verify.doc_hash_match ? 'matches' : 'MISMATCH'} · {verify.events_valid}/{verify.events_checked} custody events valid · mode: {verify.chain_mode}
            </div>
            {verify.mismatches?.length > 0 && <ul className="small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{verify.mismatches.map((m, i) => <li key={i}>{m}</li>)}</ul>}
          </div>
        </div>
      )}

      <div className="grid grid-side-main">
        <div className="stack">
          <div className="ebl">
            <div className="ebl-label">Electronic Bill of Lading · Token #{s.token_id ?? '—'}</div>
            <div className="ebl-number">{s.ebl_number}</div>
            <div className="ebl-grid">
              <div><div className="k">Shipper</div><div className="v">{s.shipper}</div></div>
              <div><div className="k">Consignee</div><div className="v">{s.consignee}</div></div>
              <div><div className="k">Current title holder</div><div className="v" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>{s.current_holder}</div></div>
              <div><div className="k">Vessel</div><div className="v">{s.vessel_name || '—'}</div></div>
              <div><div className="k">Cargo</div><div className="v">{s.cargo} ({s.cargo_type})</div></div>
              <div><div className="k">Weight · TEU</div><div className="v">{fmt(s.weight_t, 1)} t · {s.teu}</div></div>
              <div style={{ gridColumn: '1 / -1' }}><div className="k">Document hash (Keccak-256)</div><div className="v mono">{s.doc_hash || '—'}</div></div>
              <div style={{ gridColumn: '1 / -1' }}><div className="k">Mint transaction</div><div className="v mono">{s.chain_tx || '—'}</div></div>
              <div><div className="k">Issued</div><div className="v">{fmtDate(s.created_at)}</div></div>
              <div><div className="k">ETA (AI)</div><div className="v">{fmtDate(s.eta_predicted)}</div></div>
            </div>
            <div className="ebl-qr">
              <a className="btn btn-sm" href={`/track/${encodeURIComponent(s.ebl_number)}`} target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Open public tracking page
              </a>
              <span className="small muted" style={{ marginLeft: 8 }}>Anyone with this link can track the cargo without logging in.</span>
            </div>
            {verify && <VerifyStamp key={stampN} valid={verify.valid} block={lastBlock} mismatches={verify.mismatches?.length || 0} />}
          </div>

          <DocumentsCard shipment={s} onChange={() => { setVerify(null); reload(true) }} />

          <Card title="Record custody event" icon={Send}>
            <ErrorBanner error={evErr} />
            <form className="form" onSubmit={recordEvent}>
              <div className="form-row">
                <div className="field">
                  <label>Event</label>
                  <select className="select" value={ev.event_type} onChange={(e) => setEv({ ...ev, event_type: e.target.value })} required>
                    <option value="" disabled>Select</option>
                    {SHIPMENT_STATUSES.filter((x) => x !== 'booked').map((x) => <option key={x} value={x}>{STATUS_LABELS[x]}</option>)}
                  </select>
                </div>
                <div className="field"><label>Location</label><input className="input" placeholder="e.g. Port of Jebel Ali" value={ev.location} onChange={(e) => setEv({ ...ev, location: e.target.value })} required /></div>
              </div>
              <div className="field"><label>Notes <span className="faint">(optional)</span></label><input className="input" value={ev.notes} onChange={(e) => setEv({ ...ev, notes: e.target.value })} /></div>
              <button className="btn btn-primary" disabled={evBusy}>{evBusy ? <span className="spinner" /> : <Send size={15} />} {user ? 'Write event to chain' : 'Sign in to record'}</button>
            </form>
          </Card>

          <Card title="Transfer eBL title" icon={ArrowRightLeft}>
            <ErrorBanner error={trErr} />
            <p className="small muted" style={{ marginTop: 0 }}>
              Only the current holder (<b>{s.current_holder}</b>) or an admin can transfer title — enforced by the smart contract.
            </p>
            <form className="form" onSubmit={transfer}>
              <div className="field"><label>New holder</label><input className="input" list="org-list" placeholder={s.consignee} value={toHolder} onChange={(e) => setToHolder(e.target.value)} required />
                <datalist id="org-list">{(orgs.data || []).filter((o) => o.name !== s.current_holder).map((o) => <option key={o.name} value={o.name}>{o.wallet}</option>)}</datalist>
              </div>
              <button className="btn btn-dark" disabled={trBusy || (user && !canTransfer)}>
                {trBusy ? <span className="spinner" /> : <ArrowRightLeft size={15} />} {!user ? 'Sign in to transfer' : canTransfer ? 'Transfer title' : 'You are not the holder'}
              </button>
            </form>
          </Card>
        </div>

        <div className="stack">
          <CustodyChain shipment={s} verify={verify} />

          <Card title="Chain of custody" icon={History} actions={<span className="badge b-gray">{timeline.length} on-chain records</span>}>
            {!timeline.length ? <div className="faint small">No events yet.</div> : (
              <div className="timeline">
                {timeline.map((t, i) => (
                  <div key={i} className={`tl-item ${t.kind}`}>
                    <div className="tl-dot" />
                    {t.kind === 'event' ? (
                      <>
                        <div className="tl-head"><span className="tl-title">{EVENT_LABELS[t.event_type] || t.event_type}</span><span className="badge b-teal">EVENT</span></div>
                        <div className="tl-meta">{t.location} · by {t.actor} · {fmtDate(t.timestamp)}</div>
                        {t.notes && <div className="tl-meta">“{t.notes}”</div>}
                        <div className="tl-chain">
                          <span>tx <Hash value={t.tx_hash} /></span>
                          <span>block <b>#{t.block_number ?? '—'}</b></span>
                          <span>data <Hash value={t.data_hash} n={5} /></span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="tl-head"><span className="tl-title">Title transferred</span><span className="badge b-violet">TRANSFER</span></div>
                        <div className="tl-meta">{t.from_holder} → <b>{t.to_holder}</b> · {fmtDate(t.timestamp)}</div>
                        <div className="tl-chain"><span>tx <Hash value={t.tx_hash} /></span><span>block <b>#{t.block_number ?? '—'}</b></span></div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {s.cargo_type === 'reefer' && (
            <Card title="Reefer temperature log" icon={Thermometer} actions={s.temp_setpoint_c != null && <span className="badge b-blue">Setpoint {s.temp_setpoint_c} °C</span>}>
              {!temps.length ? <div className="faint small">No sensor readings yet.</div> : (
                <ResponsiveContainer width="100%" height={260}>
                  <ComposedChart data={temps} margin={{ top: 8, right: 16, left: -14, bottom: 0 }}>
                    <CartesianGrid {...GRID} />
                    <XAxis dataKey="label" {...AXIS} tick={axisTick({ fontSize: 10 })} minTickGap={40} />
                    <YAxis {...AXIS} axisLine={false} domain={['auto', 'auto']} unit="°" />
                    <Tooltip {...TOOLTIP} formatter={(v) => [`${fmt(v, 1)} °C`, 'Temperature']} />
                    {s.temp_setpoint_c != null && <ReferenceLine y={s.temp_setpoint_c} stroke={SERIES.muted} strokeDasharray="6 4" label={{ value: 'Setpoint', fontSize: 11, fill: SERIES.muted, position: 'insideTopRight' }} />}
                    {s.temp_setpoint_c != null && <ReferenceLine y={s.temp_setpoint_c + 3} stroke={SERIES.coral} strokeDasharray="2 4" label={{ value: 'Max +3°', fontSize: 10, fill: SERIES.coral, position: 'insideTopRight' }} />}
                    <Area type="monotone" dataKey="temp_c" stroke={SERIES.accent} strokeWidth={2} fill={SERIES.accent} fillOpacity={0.08} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </Card>
          )}

          <Card title="What's on-chain?" icon={FileText}>
            <div className="small muted" style={{ lineHeight: 1.65 }}>
              The full Bill of Lading stays in the database; only its <b>Keccak-256 fingerprint</b>, custody-event hashes and title transfers are written to the chain.
              <b> Verify</b> recomputes the hashes from the database and compares them to the chain — any edit to the stored record is detected immediately.
              <span className="row" style={{ gap: 4, marginTop: 6 }}><Copy size={12} /> Click any hash to copy it.</span>
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}

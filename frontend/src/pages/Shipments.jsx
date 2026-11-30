import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Plus, Search, Snowflake, AlertTriangle, Package } from 'lucide-react'
import api from '../api'
import { useAuth } from '../auth'
import { useFetch, fmt, fmtDate, shortHash, STATUS_LABELS, SHIPMENT_STATUSES } from '../utils'
import { Card, ErrorBanner, Loading, Empty, StatusPill, Modal, PortSelect } from '../components/ui'

const EMPTY_FORM = {
  container_no: '', cargo: '', cargo_type: 'dry', weight_t: 20, teu: 1,
  consignee: 'Maasvlakte Imports BV', vessel_id: '', origin: '', destination: '', temp_setpoint_c: -18,
}

function NewShipmentModal({ onClose, onCreated }) {
  const vessels = useFetch('/vessels')
  const ports = useFetch('/ports')
  const [f, setF] = useState(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e })

  function pickVessel(id) {
    const v = (vessels.data || []).find((x) => String(x.id) === String(id))
    setF({ ...f, vessel_id: id, origin: f.origin || v?.origin || '', destination: f.destination || v?.destination || '' })
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      const body = {
        container_no: f.container_no.trim().toUpperCase(), cargo: f.cargo.trim(), cargo_type: f.cargo_type,
        weight_t: Number(f.weight_t), teu: Number(f.teu), consignee: f.consignee.trim(),
        vessel_id: Number(f.vessel_id), origin: f.origin, destination: f.destination,
      }
      if (f.cargo_type === 'reefer') body.temp_setpoint_c = Number(f.temp_setpoint_c)
      const { data } = await api.post('/shipments', body)
      onCreated(data)
    } catch (e2) {
      setErr(e2)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="New shipment · mint eBL" onClose={onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose} type="button">Cancel</button>
        <button className="btn btn-primary" form="new-shipment" disabled={busy}>{busy ? <span className="spinner" /> : <FileText size={16} />} Create & mint eBL</button>
      </>}
    >
      <ErrorBanner error={err || vessels.error} />
      <form id="new-shipment" className="form" onSubmit={submit}>
        <div className="form-row">
          <div className="field"><label>Container no.</label><input className="input mono" placeholder="MSCU1234567" value={f.container_no} onChange={set('container_no')} required pattern="[A-Za-z]{4}[0-9]{7}" title="4 letters + 7 digits (ISO 6346)" /></div>
          <div className="field"><label>Cargo description</label><input className="input" placeholder="Basmati Rice" value={f.cargo} onChange={set('cargo')} required /></div>
        </div>
        <div className="form-row">
          <div className="field">
            <label>Cargo type</label>
            <select className="select" value={f.cargo_type} onChange={set('cargo_type')}>
              <option value="dry">Dry</option><option value="reefer">Reefer (temperature-controlled)</option><option value="hazardous">Hazardous (IMDG)</option>
            </select>
          </div>
          {f.cargo_type === 'reefer' ? (
            <div className="field"><label>Temperature setpoint (°C)</label><input className="input" type="number" step="0.5" value={f.temp_setpoint_c} onChange={set('temp_setpoint_c')} required /></div>
          ) : (
            <div className="field"><label>Consignee</label><input className="input" value={f.consignee} onChange={set('consignee')} required /></div>
          )}
        </div>
        {f.cargo_type === 'reefer' && (
          <div className="field"><label>Consignee</label><input className="input" value={f.consignee} onChange={set('consignee')} required /></div>
        )}
        <div className="form-row">
          <div className="field"><label>Weight (t)</label><input className="input" type="number" min="0.1" step="0.1" value={f.weight_t} onChange={set('weight_t')} required /></div>
          <div className="field"><label>TEU</label><select className="select" value={f.teu} onChange={set('teu')}><option value={1}>1 (20 ft)</option><option value={2}>2 (40 ft)</option></select></div>
        </div>
        <div className="field">
          <label>Vessel</label>
          <select className="select" value={f.vessel_id} onChange={(e) => pickVessel(e.target.value)} required>
            <option value="" disabled>{vessels.loading ? 'Loading vessels…' : 'Select vessel'}</option>
            {(vessels.data || []).map((v) => <option key={v.id} value={v.id}>{v.name} — {v.origin} → {v.destination}</option>)}
          </select>
        </div>
        <div className="form-row">
          <div className="field"><label>Port of loading</label><PortSelect ports={ports.data} value={f.origin} onChange={set('origin')} required /></div>
          <div className="field"><label>Port of discharge</label><PortSelect ports={ports.data} value={f.destination} onChange={set('destination')} required /></div>
        </div>
        <div className="banner banner-info small" style={{ marginBottom: 0 }}>
          Creating the shipment hashes the Bill of Lading document (Keccak-256) and mints an eBL token to your organisation on the blockchain.
        </div>
      </form>
    </Modal>
  )
}

export default function Shipments() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const ships = useFetch('/shipments')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [showNew, setShowNew] = useState(false)

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (ships.data || []).filter((s) =>
      (!status || s.status === status) &&
      (!term || [s.ebl_number, s.container_no, s.cargo, s.shipper, s.consignee, s.current_holder, s.vessel_name]
        .some((x) => String(x || '').toLowerCase().includes(term))))
  }, [ships.data, q, status])

  function openNew() {
    if (!user) navigate('/login?next=/shipments')
    else setShowNew(true)
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Shipments & eBLs</h1>
          <p>Every shipment carries an electronic Bill of Lading minted as a blockchain token.</p>
        </div>
        <button className="btn btn-primary" onClick={openNew}><Plus size={16} /> New shipment</button>
      </div>
      <ErrorBanner error={ships.error} onRetry={ships.reload} />

      <Card
        title={`Shipments (${rows.length})`} icon={Package} noBody
        actions={<>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-3)' }} />
            <input className="input" style={{ paddingLeft: 32, width: 240 }} placeholder="Search eBL, container, cargo…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="select" style={{ width: 170 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {SHIPMENT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
        </>}
      >
        {ships.loading && !ships.data ? <Loading /> : !rows.length ? <Empty icon={FileText}>{ships.data?.length ? 'No shipments match your filters' : 'No shipments yet'}</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr>
                <th>eBL</th><th>Container</th><th>Cargo</th><th>Route</th><th>Vessel</th><th>Title holder</th><th>Status</th><th>ETA</th><th>Chain tx</th>
              </tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="clickable" onClick={() => navigate(`/shipments/${s.id}`)}>
                    <td><b className="mono ebl-id">{s.ebl_number}</b><div className="small faint">Token #{s.token_id ?? '—'}</div></td>
                    <td className="mono">{s.container_no}</td>
                    <td>
                      <div className="row" style={{ gap: 6 }}>
                        {s.cargo_type === 'reefer' && <Snowflake size={14} style={{ color: 'var(--info)' }} />}
                        {s.cargo_type === 'hazardous' && <AlertTriangle size={14} style={{ color: 'var(--warn)' }} />}
                        {s.cargo}
                      </div>
                      <div className="small faint">{fmt(s.weight_t, 1)} t · {s.teu} TEU</div>
                    </td>
                    <td className="nowrap">{s.origin} → {s.destination}</td>
                    <td>{s.vessel_name || '—'}</td>
                    <td>{s.current_holder}</td>
                    <td><StatusPill status={s.status} /></td>
                    <td className="nowrap">{fmtDate(s.eta_predicted, false)}</td>
                    <td className="mono faint">{shortHash(s.chain_tx, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {showNew && (
        <NewShipmentModal
          onClose={() => setShowNew(false)}
          onCreated={(s) => { setShowNew(false); navigate(`/shipments/${s.id}`) }}
        />
      )}
    </>
  )
}

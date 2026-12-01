import { useRef, useState } from 'react'
import { FileText, UploadCloud, Download, ShieldCheck, ShieldAlert, FileSearch } from 'lucide-react'
import api, { errorMessage } from '../api'
import { useAuth } from '../auth'
import { useFetch, fmtDate, shortHash } from '../utils'
import { Card, ErrorBanner } from './ui'
import '../features.css'

const MAX = 10 * 1024 * 1024

function CopyHash({ value }) {
  const [copied, setCopied] = useState(false)
  return (
    <button type="button" className="doc-hash mono" title={`${value} — click to copy`}
      onClick={() => { try { navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1200) } catch { /* ignore */ } }}>
      {copied ? 'copied' : shortHash(value, 6)}
    </button>
  )
}

function kb(n) { return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB` }

/** Bill of Lading PDF: upload new versions (hash anchored on-chain), download, verify, check a local file. */
export default function DocumentsCard({ shipment, onChange }) {
  const { user } = useAuth()
  const sid = shipment.id
  const docs = useFetch(`/shipments/${sid}/documents`, { skip: !user })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [drag, setDrag] = useState(false)
  const [results, setResults] = useState({})
  const [check, setCheck] = useState(null)
  const fileRef = useRef(null)
  const checkRef = useRef(null)

  const canUpload = user && (user.role === 'admin' || user.organisation === shipment.shipper || user.organisation === shipment.current_holder)
    && shipment.status !== 'delivered'

  function validate(f) {
    if (!f) return 'No file selected'
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) return 'Only PDF files are accepted'
    if (f.size > MAX) return 'File exceeds 10 MB'
    return null
  }

  async function upload(f) {
    const v = validate(f)
    if (v) { setErr(new Error(v)); return }
    setBusy(true); setErr(null)
    try {
      const fd = new FormData()
      fd.append('file', new File([f], f.name, { type: 'application/pdf' }))
      await api.post(`/shipments/${sid}/document`, fd)
      await docs.reload(true)
      onChange?.()
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  async function verifyDoc(d) {
    setResults((r) => ({ ...r, [d.id]: { busy: true } }))
    try {
      const { data } = await api.get(`/shipments/${sid}/documents/${d.id}/verify`)
      setResults((r) => ({ ...r, [d.id]: data }))
    } catch (e) { setResults((r) => ({ ...r, [d.id]: { error: errorMessage(e) } })) }
  }

  async function download(d) {
    try {
      const { data } = await api.get(`/shipments/${sid}/documents/${d.id}/download`, { responseType: 'blob' })
      const url = URL.createObjectURL(data)
      const a = document.createElement('a')
      a.href = url; a.download = d.filename; document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (e) { setErr(e) }
  }

  async function checkFile(f) {
    const v = validate(f)
    if (v) { setCheck({ error: v }); return }
    setCheck({ busy: true, name: f.name })
    try {
      const fd = new FormData()
      fd.append('file', new File([f], f.name, { type: 'application/pdf' }))
      const { data } = await api.post(`/shipments/${sid}/documents/check`, fd)
      setCheck({ ...data, name: f.name })
    } catch (e) { setCheck({ error: errorMessage(e), name: f.name }) }
  }

  const list = docs.data || []

  return (
    <Card title="Bill of Lading document" icon={FileText} actions={list.length > 0 && <span className="badge b-gray">{list.length} version{list.length > 1 ? 's' : ''}</span>}>
      {!user ? <div className="small muted">Sign in to view and verify the Bill of Lading PDF.</div> : (
        <>
          <ErrorBanner error={err || docs.error} />
          {canUpload && (
            <div
              className={`doc-drop${drag ? ' drag' : ''}`} role="button" tabIndex={0}
              onClick={() => fileRef.current?.click()}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click() } }}
              onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files?.[0]) }}>
              {busy ? <span className="spinner" /> : <UploadCloud size={22} />}
              <div>
                <b>{busy ? 'Hashing & anchoring on-chain…' : list.length ? 'Upload a new version' : 'Upload the signed B/L (PDF)'}</b>
                <div className="small muted">Drag & drop or click · PDF only · max 10 MB. Its Keccak-256 hash is written to the chain.</div>
              </div>
              <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden
                onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} />
            </div>
          )}

          {!list.length ? <div className="faint small" style={{ marginTop: 10 }}>No document uploaded yet.</div> : (
            <div className="doc-list">
              {list.map((d) => {
                const r = results[d.id]
                return (
                  <div key={d.id} className="doc-item">
                    <div className="doc-head">
                      <span className="badge b-teal">v{d.version}</span>
                      <span className="doc-name" title={d.filename}>{d.filename}</span>
                      <span className="faint small">{kb(d.size)}</span>
                    </div>
                    <div className="doc-meta small muted">
                      <span>hash <CopyHash value={d.file_hash} /></span>
                      <span>block <b>#{d.block_number ?? '—'}</b></span>
                      <span>{d.uploaded_by} · {fmtDate(d.uploaded_at)}</span>
                    </div>
                    <div className="doc-actions">
                      <button type="button" className="btn btn-sm" onClick={() => download(d)}><Download size={14} /> Download</button>
                      <button type="button" className="btn btn-sm" onClick={() => verifyDoc(d)} disabled={r?.busy}>
                        {r?.busy ? <span className="spinner" /> : <ShieldCheck size={14} />} Verify file
                      </button>
                      {r && !r.busy && (r.error ? <span className="small" style={{ color: 'var(--danger)' }}>{r.error}</span> : (
                        <span className={`doc-verdict ${r.valid ? 'ok' : 'bad'}`}>
                          {r.valid ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
                          {r.valid ? 'Matches on-chain hash' : r.file_present === false ? 'Stored file missing' : 'Stored file altered'}
                        </span>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {list.length > 0 && (
            <div className="doc-check">
              <button type="button" className="btn btn-dark btn-sm" onClick={() => checkRef.current?.click()}>
                <FileSearch size={14} /> Check a file
              </button>
              <span className="small muted">Pick a local PDF to see whether it is an anchored version.</span>
              <input ref={checkRef} type="file" accept="application/pdf,.pdf" hidden
                onChange={(e) => { checkFile(e.target.files?.[0]); e.target.value = '' }} />
              {check && (
                <div className={`doc-verdict block ${check.busy ? '' : check.error ? 'bad' : check.authentic ? 'ok' : 'bad'}`}>
                  {check.busy ? <><span className="spinner" /> Hashing {check.name}…</>
                    : check.error ? <><ShieldAlert size={16} /> {check.error}</>
                    : check.authentic ? <><ShieldCheck size={16} /> Authentic — {check.name} matches anchored v{check.matched_version} (block #{check.block_number})</>
                    : <><ShieldAlert size={16} /> Altered or unknown — {check.name} matches no anchored version (hash {shortHash(check.file_hash, 6)})</>}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  )
}

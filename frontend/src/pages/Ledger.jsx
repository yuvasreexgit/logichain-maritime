import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Blocks, Link2, Hash, Activity, Database, Info, Search } from 'lucide-react'
import { useFetch, fmt, fmtDate, shortHash } from '../utils'
import { Card, ErrorBanner, Loading, Empty, Kpi } from '../components/ui'

const ACTION_TONE = { MINT: 'b-green', EVENT: 'b-teal', TRANSFER: 'b-violet' }

export default function Ledger() {
  const status = useFetch('/blockchain/status', { interval: 10000 })
  const ledger = useFetch('/blockchain/ledger', { params: { limit: 100 }, interval: 10000 })
  const shipments = useFetch('/shipments')
  const [filter, setFilter] = useState('')
  const [q, setQ] = useState('')

  const st = status.data
  const eblToId = useMemo(() => Object.fromEntries((shipments.data || []).map((s) => [s.ebl_number, s.id])), [shipments.data])
  const rows = (ledger.data || []).filter((r) =>
    (!filter || r.action === filter) &&
    (!q || [r.tx_hash, r.ebl_number, r.actor, r.summary].some((x) => String(x || '').toLowerCase().includes(q.toLowerCase()))))

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Blockchain ledger</h1>
          <p>Immutable record of every eBL mint, custody event and title transfer.</p>
        </div>
        {st && (st.connected
          ? <span className="badge badge-dot b-green">Connected</span>
          : <span className="badge badge-dot b-amber">Not connected</span>)}
      </div>
      <ErrorBanner error={status.error || ledger.error} onRetry={() => { status.reload(); ledger.reload() }} />

      <div className="kpis">
        <Kpi icon={Link2} label="Network" value={<span style={{ fontSize: 16 }}>{st?.network || '—'}</span>} sub={st?.mode === 'ethereum' ? 'EVM smart contract' : st ? 'Hash-chained local ledger' : ''} tint="violet" loading={status.loading && !st} />
        <Kpi icon={Blocks} label="Latest block" value={st ? `#${fmt(st.block_number)}` : '—'} sub="Auto-refresh 10s" tint="blue" loading={status.loading && !st} />
        <Kpi icon={Activity} label="Transactions" value={fmt(st?.tx_count)} sub="Mint · event · transfer" tint="teal" loading={status.loading && !st} />
        <Kpi icon={Hash} label="Contract" value={<span className="mono" style={{ fontSize: 14 }}>{st?.contract_address ? shortHash(st.contract_address, 5) : 'n/a'}</span>} sub={st?.mode === 'ethereum' ? 'EBLRegistry.sol' : 'Simulated mode'} tint="green" loading={status.loading && !st} />
      </div>

      <div className="grid grid-main-side">
        <Card
          title={`Transactions (${rows.length})`} icon={Database} noBody
          actions={<>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: '#8AA4B8' }} />
              <input className="input" style={{ paddingLeft: 32, width: 210 }} placeholder="Search hash, eBL, actor…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="select" style={{ width: 130 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All actions</option><option value="MINT">Mint</option><option value="EVENT">Event</option><option value="TRANSFER">Transfer</option>
            </select>
          </>}
        >
          {ledger.loading && !ledger.data ? <Loading /> : !rows.length ? <Empty icon={Blocks}>No transactions</Empty> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Block</th><th>Tx hash</th><th>Action</th><th>eBL</th><th>Actor</th><th>Summary</th><th>Time</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.tx_hash || i}>
                      <td className="mono"><b>#{r.block_number}</b></td>
                      <td className="mono" title={r.tx_hash}>{shortHash(r.tx_hash, 6)}</td>
                      <td><span className={`badge ${ACTION_TONE[r.action] || 'b-gray'}`}>{r.action}</span></td>
                      <td className="mono ebl-id">{eblToId[r.ebl_number] ? <Link to={`/shipments/${eblToId[r.ebl_number]}`}>{r.ebl_number}</Link> : r.ebl_number}</td>
                      <td>{r.actor}</td>
                      <td className="muted" style={{ maxWidth: 320 }}>{r.summary}</td>
                      <td className="small" style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="stack">
          <div className="info-box">
            <h4><Info size={16} color="#22D3EE" /> What is recorded on-chain?</h4>
            <ul>
              <li><b>MINT</b> — a new eBL token is created for the shipper with the Keccak-256 hash of the Bill of Lading document.</li>
              <li><b>EVENT</b> — each custody milestone (gate-in, loaded, transshipment, discharged, customs, delivered) is stored as a hash with actor, location and time.</li>
              <li><b>TRANSFER</b> — title to the cargo moves between parties; the contract only allows the current holder to transfer.</li>
              <li>Full documents stay off-chain; only fingerprints go on-chain, so data stays private yet tamper-evident.</li>
            </ul>
          </div>
          <Card title="Network details" icon={Link2}>
            {!st ? <div className="faint small">{status.loading ? 'Loading…' : 'Unavailable'}</div> : (
              <dl className="dl">
                <dt>Mode</dt><dd style={{ textTransform: 'capitalize' }}>{st.mode}</dd>
                <dt>Network</dt><dd>{st.network}</dd>
                <dt>Contract</dt><dd className="mono" style={{ wordBreak: 'break-all' }}>{st.contract_address || '—'}</dd>
                <dt>Block height</dt><dd>{fmt(st.block_number)}</dd>
                <dt>Tx count</dt><dd>{fmt(st.tx_count)}</dd>
                <dt>Connected</dt><dd>{st.connected ? 'Yes' : 'No'}</dd>
              </dl>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

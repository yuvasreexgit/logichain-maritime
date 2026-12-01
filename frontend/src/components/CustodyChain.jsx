import { Fragment } from 'react'
import { Link2, Check } from 'lucide-react'
import { Card } from './ui'
import { STATUS_LABELS } from '../utils'
import { TinyShip, useShipMotion } from './TinyShips'

/**
 * Custody chain: every custody step (the eBL issue, then each recorded event in order) is a small
 * ship, linked to the next by a chain, sailing on a thin sea line. Driven by the real shipment and
 * the result of GET /shipments/{id}/verify:
 *  - not verified yet → the chain is neutral grey
 *  - valid → links turn green one after another, each with a small check
 *  - tampered → the link to the failing step snaps (both halves spring apart) and that ship drifts
 *    off, tilted, with a red flag. Document-hash failure = the first ship (the eBL itself);
 *    "Custody event #N … does not match" = that event's ship.
 *  - Restore + Verify again → everything re-links (CSS transitions run backwards).
 * When ship animations are off or reduced motion is on, the same states are drawn without motion.
 */
function failingSteps(verify, nSteps) {
  if (!verify || verify.valid) return new Set()
  const out = new Set()
  if (verify.doc_hash_match === false) out.add(0)
  ;(verify.mismatches || []).forEach((m) => {
    const hit = /Custody event #(\d+)/.exec(m)
    if (hit) { const k = Number(hit[1]); if (k >= 1 && k < nSteps) out.add(k) }
  })
  // invalid for another reason (holder / ledger integrity): flag the latest step
  if (!out.size) out.add(nSteps - 1)
  return out
}

export default function CustodyChain({ shipment, verify }) {
  const { still } = useShipMotion()
  const events = [...(shipment.events || [])].sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
  const steps = [
    { key: 'ebl', label: 'eBL issued', sub: 'Booked' },
    ...events.map((e, i) => ({ key: e.id ?? `e${i}`, label: e.event_type === 'document_uploaded' ? 'B/L document' : (STATUS_LABELS[e.event_type] || e.event_type), sub: e.location })),
  ]
  const n = steps.length
  const fails = failingSteps(verify, n)
  const brokenLinks = new Set([...fails].map((f) => Math.max(0, f - 1)))
  const state = !verify ? 'idle' : verify.valid ? 'ok' : 'bad'

  const status = state === 'idle'
    ? <span className="badge b-gray">Not verified</span>
    : state === 'ok'
      ? <span className="badge b-green">{n} of {n} linked</span>
      : <span className="badge b-red">Chain broken</span>

  return (
    <Card title="Custody chain" icon={Link2} actions={status} className="cc-card">
      <div className={`cc cc-${state}${still ? ' cc-still' : ''}`}>
        <div className="cc-scroll">
          <div className="cc-row" role="list" aria-label="Custody steps">
            {steps.map((st, i) => {
              const adrift = fails.has(i)
              const linkBroken = i < n - 1 && state === 'bad' && brokenLinks.has(i)
              const linkOk = i < n - 1 && state !== 'idle' && !linkBroken
              return (
                <Fragment key={st.key}>
                  <div role="listitem" className={`cc-step${adrift ? ' adrift' : ''}`} style={{ '--i': i }}
                    aria-label={`${st.label}${st.sub ? `, ${st.sub}` : ''}${adrift ? ' — does not match the chain' : ''}`}>
                    <div className="cc-ship">
                      <div className="cc-bob" style={{ animationDelay: `${(-i * 0.9).toFixed(1)}s` }}>
                        <TinyShip type="container" width={44}>
                          <g className="cc-flag">
                            <path className="cc-flag-pole" d="M6 3.4 V-5" strokeWidth=".6" />
                            <path className="cc-flag-cloth" d="M6.2 -5 H11.4 L10 -3.4 L11.4 -1.8 H6.2 Z" />
                          </g>
                        </TinyShip>
                      </div>
                    </div>
                    <div className="cc-label">{st.label}</div>
                    {st.sub && <div className="cc-sub" title={st.sub}>{st.sub}</div>}
                  </div>
                  {i < n - 1 && (
                    <div className={`cc-link${linkOk ? ' ok' : ''}${linkBroken ? ' broken' : ''}`} style={{ '--i': i }} aria-hidden="true">
                      <svg viewBox="0 0 56 14" width="56" height="14">
                        <g className="cc-half cc-half-l">
                          <ellipse cx="8" cy="7" rx="5.6" ry="3" />
                          <path d="M13 7 H20" />
                          <ellipse cx="23.6" cy="7" rx="4.6" ry="2.6" />
                        </g>
                        <g className="cc-half cc-half-r">
                          <ellipse cx="32.4" cy="7" rx="4.6" ry="2.6" />
                          <path d="M36 7 H43" />
                          <ellipse cx="48" cy="7" rx="5.6" ry="3" />
                        </g>
                      </svg>
                      <span className="cc-check"><Check size={9} strokeWidth={3.2} /></span>
                    </div>
                  )}
                </Fragment>
              )
            })}
          </div>
        </div>
        <div className="cc-note small faint">
          {state === 'idle' && 'Run “Verify on blockchain” to test each link against the ledger.'}
          {state === 'ok' && 'Every step’s hash matches the chain.'}
          {state === 'bad' && (fails.has(0) && verify?.doc_hash_match === false
            ? 'The Bill of Lading itself no longer matches its on-chain hash — the eBL has drifted off the chain.'
            : 'A custody step no longer matches its on-chain hash.')}
        </div>
      </div>
    </Card>
  )
}

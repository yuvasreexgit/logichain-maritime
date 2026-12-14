import { useState, useEffect } from 'react'
import { PlayCircle } from 'lucide-react'
import { ComposedChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts'
import { useFetch, fmt, fmtDate } from '../utils'
import { Card, Loading, ErrorBanner } from './ui'
import { useChartTheme } from '../chartTheme'

/**
 * Replay one REAL arrival from the held-out test days (Danish AIS, never used for training):
 * at every 30-min snapshot, what the model predicted vs. the hours that were really left.
 */
export default function RealReplay() {
  const list = useFetch('/predict/real-arrivals?limit=300')
  const [id, setId] = useState(null)
  const detail = useFetch(id ? `/predict/real-arrivals/${id}` : null)
  const { GRID, AXIS, TOOLTIP, LEGEND, SERIES } = useChartTheme()

  useEffect(() => {
    if (!id && list.data?.arrivals?.length) setId(list.data.arrivals[0].id)
  }, [list.data, id])

  const d = detail.data
  const chart = (d?.points || []).map((p) => ({
    t: p.time.slice(11, 16), day: p.time.slice(0, 10),
    Actual: p.actual_h, Model: p.model_h, 'Distance ÷ speed': p.naive_h, "Ship's own ETA": p.reported_eta_h,
  }))
  const last = d?.points?.[0]

  return (
    <Card title="Replay a real arrival" icon={PlayCircle}
      actions={<span className="badge b-green">Real test data · never seen in training</span>}>
      <ErrorBanner error={list.error || detail.error} onRetry={() => { list.reload(); detail.reload?.() }} />
      {!list.data ? <Loading /> : (
        <div className="stack" style={{ gap: 14 }}>
          <p className="small muted" style={{ margin: 0 }}>
            Pick one of <b>{fmt(list.data.count)}</b> real cargo-ship and tanker arrivals from the test days
            ({list.data.test_days_from} onward; the model was trained only on days up to {list.data.train_until}).
            The chart shows, every 30 minutes as the ship approached, the hours really left (solid line) and what each method predicted at that moment.
          </p>
          <div className="field" style={{ maxWidth: 560 }}>
            <label>Real arrival</label>
            <select className="select" value={id || ''} onChange={(e) => setId(e.target.value)}>
              {list.data.arrivals.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.ship_type} · MMSI {a.mmsi} · {a.length_m ? `${fmt(a.length_m, 0)} m · ` : ''}arrived {fmtDate(a.arrival_time)} · {a.snapshots} points
                </option>
              ))}
            </select>
          </div>
          {!d ? <Loading /> : (
            <>
              <div className="grid grid-4" style={{ gap: 10 }}>
                <div className="stat-box"><div className="k">First prediction</div><div className="v">{fmt(d.first_hours_before, 1)} h before · {fmt(d.start_distance_nm, 0)} nm out</div></div>
                <div className="stat-box"><div className="k">Model avg error</div><div className="v" style={{ color: 'var(--success)' }}>{fmt(d.model_mae_h, 2)} h</div></div>
                <div className="stat-box"><div className="k">Distance ÷ speed avg error</div><div className="v">{fmt(d.naive_mae_h, 2)} h</div></div>
                <div className="stat-box"><div className="k">Ship's own ETA avg error</div><div className="v">{d.reported_eta_mae_h == null ? 'not broadcast' : `${fmt(d.reported_eta_mae_h, 2)} h`}</div></div>
              </div>
              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={chart} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="t" {...AXIS} interval="preserveStartEnd" />
                  <YAxis {...AXIS} unit=" h" />
                  <Tooltip {...TOOLTIP} labelFormatter={(l, p) => `${p?.[0]?.payload?.day || ''} ${l}`}
                    formatter={(v, n) => [v == null ? '—' : `${fmt(v, 2)} h`, n]} />
                  <Legend {...LEGEND} />
                  <Line type="monotone" dataKey="Actual" stroke={SERIES.text} strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="Model" stroke={SERIES.accent} strokeWidth={2.5} dot={{ r: 2 }} />
                  <Line type="monotone" dataKey="Distance ÷ speed" stroke={SERIES.muted} strokeDasharray="5 4" dot={false} />
                  <Line type="monotone" dataKey="Ship's own ETA" stroke={SERIES.amber} strokeDasharray="2 3" dot={false} connectNulls={false} />
                </ComposedChart>
              </ResponsiveContainer>
              <div className="small muted">
                {last && <>When first observed the ship was {fmt(last.distance_nm, 0)} nm from its berth at {fmt(last.speed_kn, 1)} kn. </>}
                The model only uses what was known at each moment: position, recent speed history, ship size and the crew's broadcast ETA.
                {' '}{list.data.attribution}.
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  )
}

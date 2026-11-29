import { Anchor } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
  ScatterChart, Scatter, ReferenceLine,
} from 'recharts'
import { useFetch, fmt } from '../utils'
import { Card } from './ui'
import { useChartTheme } from '../chartTheme'

/** Results of the delay/ETA model re-trained and tested on real AIS data (backend: ml/ais_real.py). */
export default function RealValidation() {
  const { data } = useFetch('/predict/real-validation')
  const { GRID, AXIS, BAR_TOOLTIP, TOOLTIP, LEGEND, REF_LINE, SERIES } = useChartTheme()
  if (!data) return null // not run yet: the section simply doesn't show
  const m = data.metrics
  // Median, not mean: crew-entered ETAs are sometimes days stale, which would inflate the mean comparison.
  const vsEta = m.baseline_reported_eta.median_ae_h ? (1 - m.model_on_eta_subset.median_ae_h / m.baseline_reported_eta.median_ae_h) * 100 : null
  const vsNaive = (1 - m.model.median_ae_h / m.baseline_naive_speed.median_ae_h) * 100
  const maxAxis = Math.ceil(Math.max(...data.scatter.map((d) => Math.max(d.actual, d.pred)), 1))

  return (
    <Card title="Validated on real ship data" icon={Anchor}
      actions={<span className="badge b-green">Real AIS · Danish Maritime Authority</span>}>
      <div className="stack" style={{ gap: 16 }}>
        <p className="small muted" style={{ margin: 0 }}>
          The same XGBoost approach, trained on <b>real AIS position reports</b> from {fmt(data.n_vessels)} cargo ships and
          tankers ({fmt(data.n_arrivals)} real port arrivals, {fmt(data.n_snapshots)} prediction points) and tested on
          later days it never saw ({data.test.from} onward). Task: predict the hours remaining until the ship actually arrives.
        </p>
        <div className="grid grid-4" style={{ gap: 10 }}>
          <div className="stat-box"><div className="k">Typical error (median)</div><div className="v">{fmt(m.model.median_ae_h * 60, 0)} min</div></div>
          <div className="stat-box"><div className="k">Within ±1 hour</div><div className="v">{fmt(m.model.within_1h_pct, 1)}%</div></div>
          <div className="stat-box">
            <div className="k">vs ship's own ETA (median error)</div>
            <div className="v" style={{ color: vsEta > 0 ? 'var(--success)' : 'var(--danger)' }}>
              {vsEta == null ? '—' : `${vsEta > 0 ? '' : '+'}${fmt(Math.abs(vsEta), 0)}% ${vsEta > 0 ? 'less error' : 'more error'}`}
            </div>
          </div>
          <div className="stat-box">
            <div className="k">vs distance ÷ speed (median)</div>
            <div className="v" style={{ color: vsNaive > 0 ? 'var(--success)' : 'var(--danger)' }}>
              {`${fmt(Math.abs(vsNaive), 0)}% ${vsNaive > 0 ? 'less error' : 'more error'}`}
            </div>
          </div>
        </div>

        <div className="grid grid-2" style={{ alignItems: 'start' }}>
          <div>
            <div className="label" style={{ marginBottom: 6 }}>Average error by how far ahead we predict (hours)</div>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.by_horizon} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid {...GRID} vertical={false} />
                <XAxis dataKey="horizon" {...AXIS} />
                <YAxis {...AXIS} />
                <Tooltip {...BAR_TOOLTIP} formatter={(v, n) => [v == null ? '—' : `${fmt(v, 2)} h`, n]} />
                <Legend {...LEGEND} iconType="square" />
                <Bar dataKey="model" name="Our model" fill={SERIES.accent} radius={3} maxBarSize={16} />
                <Bar dataKey="reported" name="Ship's reported ETA" fill={SERIES.amber} fillOpacity={0.8} radius={3} maxBarSize={16} />
                <Bar dataKey="naive" name="Distance ÷ speed" fill={SERIES.muted} fillOpacity={0.6} radius={3} maxBarSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <div className="label" style={{ marginBottom: 6 }}>Predicted vs actual hours to arrival (test days)</div>
            <ResponsiveContainer width="100%" height={240}>
              <ScatterChart margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis type="number" dataKey="actual" name="Actual" unit=" h" domain={[0, maxAxis]} {...AXIS} />
                <YAxis type="number" dataKey="pred" name="Predicted" unit=" h" domain={[0, maxAxis]} {...AXIS} />
                <Tooltip {...TOOLTIP} formatter={(v, n) => [`${fmt(v, 1)} h`, n]} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: maxAxis, y: maxAxis }]} stroke={REF_LINE} strokeDasharray="4 4" />
                <Scatter data={data.scatter} fill={SERIES.accent} fillOpacity={0.5} shape="circle" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="small muted">
          Average error (MAE): model {fmt(m.model.mae_h, 2)} h · distance ÷ speed {fmt(m.baseline_naive_speed.mae_h, 2)} h ·
          ship's reported ETA {fmt(m.baseline_reported_eta.mae_h, 2)} h (inflated by stale crew-entered ETAs).{' '}
          {data.method} Only {fmt(data.pct_with_reported_eta, 0)}% of points had a usable crew-reported ETA; the
          comparison with it uses that subset. {data.attribution}.
        </div>
      </div>
    </Card>
  )
}

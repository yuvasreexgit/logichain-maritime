/**
 * Shared Recharts styling for the deep-sea dark theme.
 * Spread these props onto Recharts primitives, e.g. <CartesianGrid {...GRID} />, <XAxis {...AXIS} />.
 */
export const SERIES = {
  cyan: '#22D3EE', aqua: '#2DD4BF', sky: '#38BDF8', violet: '#A78BFA',
  coral: '#FB7185', amber: '#FBBF24', emerald: '#34D399', blue: '#60A5FA',
  text: '#E2EEF7', muted: '#8AA4B8', faint: '#6E889C',
}

export const GRID = { stroke: 'rgba(148, 197, 230, 0.09)', strokeDasharray: '2 5' }

const TICK = { fill: SERIES.muted, fontSize: 11, fontFamily: 'Inter, system-ui, sans-serif' }
export const AXIS = {
  tick: TICK,
  axisLine: { stroke: 'rgba(148, 197, 230, 0.16)' },
  tickLine: false,
}
export const axisTick = (extra = {}) => ({ ...TICK, ...extra })

export const TOOLTIP = {
  contentStyle: {
    background: 'rgba(6, 22, 38, 0.94)',
    border: '1px solid rgba(34, 211, 238, 0.25)',
    borderRadius: 12,
    boxShadow: '0 16px 40px -12px rgba(0,0,0,.8), 0 0 24px -10px rgba(34,211,238,.4)',
    color: SERIES.text,
    fontSize: 12,
    padding: '8px 12px',
  },
  labelStyle: { color: SERIES.muted, marginBottom: 4, fontSize: 11 },
  itemStyle: { padding: '1px 0' },
  cursor: { stroke: 'rgba(34, 211, 238, 0.35)', strokeWidth: 1, strokeDasharray: '3 3' },
}
/** Tooltip props for bar charts (filled hover band instead of a line). */
export const BAR_TOOLTIP = { ...TOOLTIP, cursor: { fill: 'rgba(34, 211, 238, 0.06)' } }

export const LEGEND = { wrapperStyle: { fontSize: 12, color: SERIES.muted, paddingTop: 6 }, iconType: 'plainline', iconSize: 14 }

export const REF_LINE = 'rgba(148, 197, 230, 0.35)'

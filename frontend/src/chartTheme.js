/**
 * Recharts styling that follows the current theme + accent.
 *   const { GRID, AXIS, TOOLTIP, SERIES } = useChartTheme()
 *   <CartesianGrid {...GRID} /> <XAxis {...AXIS} /> <Line stroke={SERIES.accent} />
 * Components re-render (and charts recolour) whenever the scheme or accent changes.
 */
import { useMemo } from 'react'
import { useTheme } from './ThemeContext'

const FONT = "'IBM Plex Sans', system-ui, sans-serif"

export function buildChartTheme(t) {
  const SERIES = {
    accent: t.accent, cyan: t.accent, aqua: t.accent,
    sky: t.info, blue: t.info, violet: t.violet,
    coral: t.danger, amber: t.warn, emerald: t.success,
    text: t.text, muted: t.text3, faint: t.text4,
  }
  const TICK = { fill: t.text3, fontSize: 11, fontFamily: FONT }
  const TOOLTIP = {
    contentStyle: {
      background: t.surface,
      border: `1px solid ${t.line2}`,
      borderRadius: 8,
      boxShadow: t.shadow3 || 'none',
      color: t.text,
      fontSize: 12,
      fontFamily: FONT,
      padding: '8px 12px',
    },
    labelStyle: { color: t.text3, marginBottom: 4, fontSize: 11 },
    itemStyle: { padding: '1px 0' },
    cursor: { stroke: t.line2, strokeWidth: 1 },
  }
  return {
    SERIES,
    /** categorical order for multi-series / multi-route colouring — accent first */
    CATEGORICAL: [t.accent, t.violet, t.info, t.warn, t.danger, t.success, t.text3],
    RISK: { high: t.danger, medium: t.warn, low: t.success },
    GRID: { stroke: t.grid, strokeDasharray: '0' },
    AXIS: { tick: TICK, axisLine: { stroke: t.line2 }, tickLine: false },
    axisTick: (extra = {}) => ({ ...TICK, ...extra }),
    TOOLTIP,
    BAR_TOOLTIP: { ...TOOLTIP, cursor: { fill: t.accentSoft } },
    LEGEND: { wrapperStyle: { fontSize: 12, color: t.text2, paddingTop: 6, fontFamily: FONT }, iconType: 'plainline', iconSize: 14 },
    REF_LINE: t.text4,
  }
}

export function useChartTheme() {
  const { tokens } = useTheme()
  return useMemo(() => buildChartTheme(tokens), [tokens])
}

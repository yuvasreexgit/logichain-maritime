import { useEffect, useState, useCallback, useRef } from 'react'
import api from './api'

export const fmt = (n, digits = 0) =>
  n === null || n === undefined || Number.isNaN(Number(n))
    ? '—'
    : Number(n).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 })

export const fmtUsd = (n) =>
  n === null || n === undefined ? '—' : '$' + Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 })

export const fmtPct = (n, digits = 1) =>
  n === null || n === undefined ? '—' : (Number(n) * 100).toFixed(digits) + '%'

export function fmtDate(iso, withTime = true) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, withTime
    ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' })
}

export function shortHash(h, n = 6) {
  if (!h) return '—'
  return h.length > 2 * n + 4 ? `${h.slice(0, n + 2)}…${h.slice(-n)}` : h
}

/** Risk colours as CSS values (theme-aware). For SVG/Leaflet use useChartTheme().RISK instead. */
export const RISK_COLORS = { high: 'var(--danger)', medium: 'var(--warn)', low: 'var(--success)' }

export const STATUS_LABELS = {
  booked: 'Booked', gate_in: 'Gate In', loaded: 'Loaded', in_transit: 'In Transit',
  transshipment: 'Transshipment', discharged: 'Discharged', customs_cleared: 'Customs Cleared',
  delivered: 'Delivered', underway: 'Underway', at_port: 'At Port', anchored: 'Anchored',
}
export const SHIPMENT_STATUSES = ['booked', 'gate_in', 'loaded', 'in_transit', 'transshipment', 'discharged', 'customs_cleared', 'delivered']

/**
 * Unwrap longitudes so a polyline crossing the antimeridian is drawn continuously
 * rather than streaking across the whole map.
 */
export function unwrapPath(path) {
  if (!Array.isArray(path) || path.length === 0) return []
  const out = [[path[0][0], path[0][1]]]
  let offset = 0
  for (let i = 1; i < path.length; i++) {
    const prevLon = path[i - 1][1]
    const lon = path[i][1]
    const delta = lon - prevLon
    if (delta > 180) offset -= 360
    else if (delta < -180) offset += 360
    out.push([path[i][0], lon + offset])
  }
  return out
}

/** Simple data-fetching hook with loading / error / reload and optional polling. */
export function useFetch(url, { interval = 0, params, skip = false } = {}) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(!skip)
  const paramsKey = JSON.stringify(params || {})
  const mounted = useRef(true)

  const load = useCallback(async (silent = false) => {
    if (!url || skip) return
    if (!silent) setLoading(true)
    try {
      const res = await api.get(url, { params: JSON.parse(paramsKey) })
      if (mounted.current) { setData(res.data); setError(null) }
    } catch (e) {
      if (mounted.current) setError(e)
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [url, paramsKey, skip])

  useEffect(() => {
    mounted.current = true
    load()
    let t
    if (interval > 0) t = setInterval(() => load(true), interval)
    return () => { mounted.current = false; if (t) clearInterval(t) }
  }, [load, interval])

  return { data, error, loading, reload: load, setData }
}

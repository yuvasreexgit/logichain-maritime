import { useEffect } from 'react'
import { MapContainer, TileLayer, CircleMarker, Tooltip, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { fmt, fmtUsd, unwrapPath } from '../utils'
import { TILE_PROPS } from './WorldMap'

export const INV_STATUS_COLORS = {
  shortage: '#FB7185',
  low: '#FBBF24',
  healthy: '#34D399',
  surplus: '#60A5FA',
}

// ---------------------------------------------------------------- executed-plan animation
const BOX_COLORS = ['#F59E0B', '#2DD4BF', '#FB7185', '#60A5FA']
const SAIL_MS = 3800
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)

function pointAlong(path, cum, total, k) {
  const d = k * total
  let i = 1
  while (i < cum.length - 1 && cum[i] < d) i++
  const seg = cum[i] - cum[i - 1] || 1
  const f = Math.min(1, Math.max(0, (d - cum[i - 1]) / seg))
  return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f]
}

/**
 * After a plan is executed: a little convoy of containers sails each ship move along its real
 * sea route, then a "+N TEU" tag rises at the receiving port. Imperative Leaflet, one rAF, ~5 s.
 */
function SailingBoxes({ run }) {
  const map = useMap()
  useEffect(() => {
    const moves = (run?.moves || []).filter((m) => m.mode === 'ship' && m.path?.length > 1)
    if (!moves.length || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
    const group = L.layerGroup().addTo(map)
    const items = moves.map((m, i) => {
      const path = unwrapPath(m.path)
      const cum = [0]
      for (let j = 1; j < path.length; j++) cum.push(cum[j - 1] + Math.hypot(path[j][0] - path[j - 1][0], path[j][1] - path[j - 1][1]))
      L.polyline(path, { color: '#22D3EE', weight: 1.4, opacity: 0.4, dashArray: '3 6', interactive: false }).addTo(group)
      const n = Math.min(3, 1 + Math.floor((m.qty_teu || 0) / 120))
      const markers = Array.from({ length: n }, (_, j) => L.marker(path[0], {
        interactive: false, keyboard: false, opacity: 0,
        icon: L.divIcon({ className: 'tbox-wrap', html: `<span class="tbox" style="--bc:${BOX_COLORS[(i + j) % BOX_COLORS.length]}"></span>`, iconSize: [12, 8], iconAnchor: [6, 4] }),
      }).addTo(group))
      return { m, path, cum, total: cum[cum.length - 1] || 1, markers, delay: i * 220, landed: false }
    })
    let raf = 0
    let done = 0
    const t0 = performance.now()
    const step = (t) => {
      let busy = false
      items.forEach((it) => {
        it.markers.forEach((mk, j) => {
          const k = Math.min(1, Math.max(0, (t - t0 - it.delay - j * 160) / SAIL_MS))
          if (k < 1) busy = true
          mk.setLatLng(pointAlong(it.path, it.cum, it.total, easeInOut(k)))
          mk.setOpacity(k <= 0 ? 0 : k < 0.08 ? k / 0.08 : k > 0.94 ? (1 - k) / 0.06 : 1)
        })
        if (!it.landed && t - t0 - it.delay >= SAIL_MS) {
          it.landed = true
          L.marker(it.path[it.path.length - 1], {
            interactive: false, keyboard: false,
            icon: L.divIcon({ className: 'teu-pop-wrap', html: `<span class="teu-pop">+${Math.round(it.m.qty_teu)} TEU</span>`, iconSize: [0, 0] }),
          }).addTo(group)
        }
      })
      if (busy) raf = requestAnimationFrame(step)
      else done = window.setTimeout(() => group.remove(), 1900)
    }
    raf = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(raf); clearTimeout(done); group.remove() }
  }, [run, map])
  return null
}

/**
 * Ports coloured by inventory status (marker size ~ stock on hand) plus optional
 * repositioning moves drawn along their sea routes. Leased boxes are shown as a
 * dashed violet ring on the receiving port.
 */
export default function InventoryMap({ ports = [], moves = [], selected, onSelect, height = 440, sailing }) {
  const maxStock = Math.max(1, ...ports.map((p) => p.on_hand || 0))
  const shipMoves = moves.filter((m) => m.mode === 'ship' && m.path)
  const maxQty = Math.max(1, ...shipMoves.map((m) => m.qty_teu))
  const leased = {}
  moves.filter((m) => m.mode === 'lease').forEach((m) => { leased[m.to] = (leased[m.to] || 0) + m.qty_teu })
  const byCode = Object.fromEntries(ports.map((p) => [p.port_code, p]))

  return (
    <MapContainer center={[22, 40]} zoom={2} minZoom={2} worldCopyJump className="map" style={{ height }} scrollWheelZoom>
      <TileLayer {...TILE_PROPS} />
      <SailingBoxes run={sailing} />

      {shipMoves.map((m, i) => (
        <Polyline
          key={`mvg-${i}-${m.from}-${m.to}`}
          positions={unwrapPath(m.path)} interactive={false}
          pathOptions={{ color: '#22D3EE', weight: 5 + 12 * (m.qty_teu / maxQty), opacity: 0.1, lineCap: 'round' }}
        />
      ))}
      {shipMoves.map((m, i) => (
        <Polyline
          key={`mv-${i}-${m.from}-${m.to}`}
          positions={unwrapPath(m.path)}
          pathOptions={{ color: '#22D3EE', weight: 1.2 + 4 * (m.qty_teu / maxQty), opacity: 0.85, dashArray: '8 6', lineCap: 'round' }}
        >
          <Tooltip sticky>
            <b>{m.from_name} → {m.to_name}</b><br />
            {fmt(m.qty_teu)} TEU · {fmt(m.distance_nm)} nm · {fmtUsd(m.cost_usd)}
          </Tooltip>
        </Polyline>
      ))}

      {Object.entries(leased).map(([code, qty]) => byCode[code] && (
        <CircleMarker
          key={`lease-${code}`}
          center={[byCode[code].lat, byCode[code].lon]}
          radius={16}
          pathOptions={{ color: '#A78BFA', weight: 1.5, dashArray: '4 4', fill: false }}
        >
          <Tooltip direction="right">Lease {fmt(qty)} TEU at {byCode[code].name}</Tooltip>
        </CircleMarker>
      ))}

      {ports.map((p) => {
        const sel = p.port_code === selected
        const color = INV_STATUS_COLORS[p.status] || '#8AA4B8'
        return (
          <CircleMarker
            key={`${p.port_code}-${sel ? 1 : 0}`}
            center={[p.lat, p.lon]}
            radius={5 + 9 * Math.sqrt((p.on_hand || 0) / maxStock)}
            pathOptions={{ color: sel ? '#F0FDFF' : color, weight: sel ? 2.5 : 1, opacity: sel ? 1 : 0.9, fillColor: color, fillOpacity: sel ? 0.85 : 0.45, className: sel ? 'port-dot-hl' : 'port-dot' }}
            eventHandlers={onSelect ? { click: () => onSelect(p.port_code) } : undefined}
          >
            <Tooltip direction="top">
              <b>{p.name}</b> ({p.port_code})<br />
              On hand {fmt(p.on_hand)} TEU · safety stock {fmt(p.safety_stock)}<br />
              {p.days_of_cover != null ? `${fmt(p.days_of_cover, 1)} days of cover · ` : ''}
              <b style={{ color }}>{p.status}</b>
            </Tooltip>
          </CircleMarker>
        )
      })}
    </MapContainer>
  )
}

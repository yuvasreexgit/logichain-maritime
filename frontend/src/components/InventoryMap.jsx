import { MapContainer, TileLayer, CircleMarker, Tooltip, Polyline } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { fmt, fmtUsd, unwrapPath } from '../utils'

const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'
const ATTRIB = 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'

export const INV_STATUS_COLORS = {
  shortage: '#e11d48',
  low: '#f59e0b',
  healthy: '#10b981',
  surplus: '#3b82f6',
}

/**
 * Ports coloured by inventory status (marker size ~ stock on hand) plus optional
 * repositioning moves drawn along their sea routes. Leased boxes are shown as a
 * dashed violet ring on the receiving port.
 */
export default function InventoryMap({ ports = [], moves = [], selected, onSelect, height = 440 }) {
  const maxStock = Math.max(1, ...ports.map((p) => p.on_hand || 0))
  const shipMoves = moves.filter((m) => m.mode === 'ship' && m.path)
  const maxQty = Math.max(1, ...shipMoves.map((m) => m.qty_teu))
  const leased = {}
  moves.filter((m) => m.mode === 'lease').forEach((m) => { leased[m.to] = (leased[m.to] || 0) + m.qty_teu })
  const byCode = Object.fromEntries(ports.map((p) => [p.port_code, p]))

  return (
    <MapContainer center={[22, 40]} zoom={2} minZoom={2} worldCopyJump className="map" style={{ height }} scrollWheelZoom>
      <TileLayer url={TILE_URL} attribution={ATTRIB} maxZoom={16} />

      {shipMoves.map((m, i) => (
        <Polyline
          key={`mv-${i}-${m.from}-${m.to}`}
          positions={unwrapPath(m.path)}
          pathOptions={{ color: '#0d9488', weight: 1.5 + 5 * (m.qty_teu / maxQty), opacity: 0.75, dashArray: '8 6' }}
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
          pathOptions={{ color: '#7c3aed', weight: 2, dashArray: '4 4', fill: false }}
        >
          <Tooltip direction="right">Lease {fmt(qty)} TEU at {byCode[code].name}</Tooltip>
        </CircleMarker>
      ))}

      {ports.map((p) => {
        const sel = p.port_code === selected
        const color = INV_STATUS_COLORS[p.status] || '#8a99ad'
        return (
          <CircleMarker
            key={p.port_code}
            center={[p.lat, p.lon]}
            radius={5 + 9 * Math.sqrt((p.on_hand || 0) / maxStock)}
            pathOptions={{ color: sel ? '#0a1f3a' : '#ffffff', weight: sel ? 3 : 1.5, fillColor: color, fillOpacity: 0.9 }}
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

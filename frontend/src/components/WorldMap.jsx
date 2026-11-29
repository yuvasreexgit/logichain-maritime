import { MapContainer, TileLayer, CircleMarker, Marker, Tooltip, Popup, Polyline, useMap } from 'react-leaflet'
import { useEffect } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { RISK_COLORS, fmt, fmtDate, unwrapPath, STATUS_LABELS } from '../utils'
import { vesselMarkerSvg } from './Ships'

// Fix Leaflet's default marker icon paths under bundlers (we mostly use CircleMarkers, but keep this safe).
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow })

// Esri World Light Gray Canvas — clean, keyless basemap (CARTO tiles now require an API key).
const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'
const ATTRIB = 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'

// Cute top-down ship markers, rotated to the vessel's heading and coloured by delay risk.
// Icons are cached so the 10 s refresh doesn't rebuild DOM for unchanged vessels.
const iconCache = new Map()
function shipIcon(color, heading, selected) {
  const hdg = Number.isFinite(Number(heading)) ? Math.round(Number(heading) / 5) * 5 : 0
  const key = `${color}|${hdg}|${selected ? 1 : 0}`
  let icon = iconCache.get(key)
  if (!icon) {
    const size = selected ? 34 : 26
    icon = L.divIcon({
      className: `ship-marker${selected ? ' ship-marker-sel' : ''}`,
      html: `<div class="ship-marker-inner" style="transform: rotate(${hdg}deg)">${vesselMarkerSvg(color, size)}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
    })
    iconCache.set(key, icon)
  }
  return icon
}

function FitBounds({ paths }) {
  const map = useMap()
  const key = JSON.stringify((paths || []).map((p) => [p.length, p[0], p[p.length - 1]]))
  useEffect(() => {
    const pts = (paths || []).flat()
    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 6 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}

/**
 * Generic world map.
 *  - ports: [{code,name,lat,lon,congestion_index}]
 *  - vessels: [{id,name,lat,lon,delay_risk,...}]
 *  - routes: [{ path, color, weight, dash, opacity, onClick, label }]
 */
export default function WorldMap({
  ports = [], vessels = [], routes = [], selectedVesselId, onVesselClick,
  height = 440, fitTo, center = [20, 40], zoom = 2, showPorts = true, highlightPorts = [],
}) {
  const unwrapped = routes.map((r) => ({ ...r, path: unwrapPath(r.path) }))
  return (
    <MapContainer
      center={center} zoom={zoom} minZoom={2} worldCopyJump
      className="map" style={{ height }} scrollWheelZoom
    >
      <TileLayer url={TILE_URL} attribution={ATTRIB} maxZoom={16} />

      {unwrapped.map((r, i) => (
        <Polyline
          key={`r-${i}-${r.path.length}`}
          positions={r.path}
          pathOptions={{ color: r.color || '#0d9488', weight: r.weight || 3, opacity: r.opacity ?? 0.9, dashArray: r.dash }}
          eventHandlers={r.onClick ? { click: r.onClick } : undefined}
        >
          {r.label && <Tooltip sticky>{r.label}</Tooltip>}
        </Polyline>
      ))}

      {showPorts && ports.map((p) => {
        const hl = highlightPorts.includes(p.code)
        const c = p.congestion_index ?? 0.3
        return (
          <CircleMarker
            key={p.code}
            center={[p.lat, p.lon]}
            radius={hl ? 8 : 4 + c * 7}
            pathOptions={{ color: hl ? '#0a1f3a' : '#1b3a63', weight: hl ? 2.5 : 1, fillColor: hl ? '#14b8a6' : '#3b5b86', fillOpacity: hl ? 0.95 : 0.45 }}
          >
            <Tooltip direction="top">
              <b>{p.name}</b> ({p.code})<br />
              Congestion: {fmt((p.congestion_index || 0) * 100)}% · Avg wait {fmt(p.avg_wait_h, 1)} h
            </Tooltip>
          </CircleMarker>
        )
      })}

      {vessels.map((v) => {
        const sel = v.id === selectedVesselId
        const color = RISK_COLORS[v.delay_risk] || '#0ea5e9'
        return (
          <Marker
            key={v.id}
            position={[v.lat, v.lon]}
            icon={shipIcon(color, v.heading, sel)}
            zIndexOffset={sel ? 1000 : 0}
            eventHandlers={onVesselClick ? { click: () => onVesselClick(v) } : undefined}
          >
            <Popup>
              <b>{v.name}</b> <span style={{ color: '#8a99ad' }}>IMO {v.imo}</span><br />
              {v.origin} → {v.destination} · {STATUS_LABELS[v.status] || v.status}<br />
              {fmt(v.speed_kn, 1)} kn · hdg {fmt(v.heading)}°<br />
              ETA (pred.): {fmtDate(v.eta_predicted)}<br />
              Predicted delay: <b style={{ color }}>{fmt(v.predicted_delay_h, 1)} h</b>
            </Popup>
          </Marker>
        )
      })}

      {fitTo && <FitBounds paths={fitTo.map(unwrapPath)} />}
    </MapContainer>
  )
}

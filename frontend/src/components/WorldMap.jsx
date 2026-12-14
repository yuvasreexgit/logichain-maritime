import { MapContainer, TileLayer, CircleMarker, Marker, Tooltip, Popup, Polyline, useMap } from 'react-leaflet'
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { fmt, fmtDate, unwrapPath, STATUS_LABELS } from '../utils'
import { vesselMarkerSvg } from './Ships'
import { useTheme } from '../ThemeContext'

// Fix Leaflet's default marker icon paths under bundlers (we mostly use CircleMarkers, but keep this safe).
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow })

// Esri World Light / Dark Gray Canvas — keyless basemaps (CARTO's public tiles now return "API key required").
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas'
export const TILE_URLS = {
  light: `${ESRI}/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
  dark: `${ESRI}/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
}
export const TILE_URL = TILE_URLS.dark
export const ATTRIB = 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'
export const TILE_PROPS = { url: TILE_URL, attribution: ATTRIB, maxZoom: 16 }

/** Basemap that follows the light/dark theme. */
export function ThemedTiles() {
  const { scheme } = useTheme()
  const url = TILE_URLS[scheme] || TILE_URLS.light
  return <TileLayer key={url} url={url} attribution={ATTRIB} maxZoom={16} />
}

// Flat top-down hull markers with a little V wake whose length follows the vessel's reported speed,
// coloured by delay risk. Heading is applied imperatively (so it can turn smoothly), which keeps the
// icon cache tiny: colour × outline × selected × speed bucket. Wake colour comes from CSS (--map-wake).
const iconCache = new Map()
function shipIcon(color, selected, speedKn, stroke) {
  const kn = Math.max(0, Math.min(24, Math.round((Number(speedKn) || 0) / 3) * 3))
  const key = `${color}|${stroke}|${selected ? 1 : 0}|${kn}`
  let icon = iconCache.get(key)
  if (!icon) {
    const size = selected ? 32 : 24
    const len = kn < 1 ? 0 : Math.round(size * 0.35 + kn * (selected ? 1.25 : 0.95))
    const half = Math.round(len * 0.36)
    const wake = len
      ? `<svg class="ship-wake" width="${half * 2 + 2}" height="${len}" viewBox="0 0 ${half * 2 + 2} ${len}" style="top:${Math.round(size * 0.86)}px;margin-left:${-(half + 1)}px">`
        + `<path d="M${half + 1} 0 L1 ${len} M${half + 1} 0 L${half * 2 + 1} ${len}" stroke-width="1" fill="none" stroke-linecap="round" stroke-dasharray="3 2.5" class="ship-wake-arms"/>`
        + `<path d="M${half + 1} 0 V${Math.round(len * 0.7)}" stroke-width="1.6" fill="none" stroke-linecap="round" class="ship-wake-core"/></svg>`
      : ''
    icon = L.divIcon({
      className: `ship-marker${selected ? ' ship-marker-sel' : ''}`,
      html: `<div class="ship-marker-inner" style="--c:${color}">${wake}<span class="ship-halo"></span>${vesselMarkerSvg(color, size, stroke)}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
    })
    iconCache.set(key, icon)
  }
  return icon
}

// ---------------------------------------------------------------- gliding vessels
// Recent fixes per vessel survive page changes (dashboard ⇄ fleet) so the wake trail persists.
const TRAILS = new Map()
const TRAIL_N = 12
const TWEEN_MS = 1600
const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)

/**
 * One rAF loop for every marker on a map. On each fresh fix a vessel tweens from where it is drawn
 * to the reported position (eased, shortest way across the antimeridian), then keeps creeping along
 * at the velocity measured between its last two fixes (dead reckoning, capped at 20 s so a stale
 * feed doesn't send ships sailing off). Between tweens the loop only ticks ~4×/s.
 */
class Glide {
  constructor(map) {
    this.map = map
    this.items = new Map()
    this.layer = L.layerGroup()
    this.raf = 0
    this.last = 0
    this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    this.tick = this.tick.bind(this)  }

  attach() { if (!this.map.hasLayer(this.layer)) this.layer.addTo(this.map); this.kick() }
  detach() { cancelAnimationFrame(this.raf); this.raf = 0; this.layer.remove() }
  kick() { if (!this.raf && this.items.size) this.raf = requestAnimationFrame(this.tick) }

  fix(id, marker, v, color) {
    const now = performance.now()
    const lat = Number(v.lat); const lon = Number(v.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    let it = this.items.get(id)
    if (!it) {
      it = { marker, color, fixLat: lat, fixLon: lon, fixT: now, vLat: 0, vLon: 0, cur: [lat, lon], from: null, t0: 0, hdg: null, group: L.layerGroup().addTo(this.layer), head: null }
      this.items.set(id, it)
      this.record(id, lat, lon)
    } else {
      it.marker = marker
      it.color = color
      const dLon = wrap180(lon - it.fixLon)
      const moved = lat !== it.fixLat || dLon !== 0
      if (moved) {
        const dt = (now - it.fixT) / 1000
        const near = Math.abs(lat - it.fixLat) < 3 && Math.abs(dLon) < 3
        if (!this.reduced && near && dt > 0.5 && dt < 90) { it.vLat = (lat - it.fixLat) / dt; it.vLon = dLon / dt } else { it.vLat = 0; it.vLon = 0 }
        it.from = this.reduced || !near ? null : [...it.cur]
        it.t0 = now
        it.fixLat = lat
        it.fixLon = it.cur[1] + wrap180(lon - it.cur[1]) // unwrapped next to where she's drawn
        it.fixT = now
        if (!it.from) { it.cur = [lat, it.fixLon]; marker?.setLatLng(it.cur) }
        this.record(id, lat, lon)
      }
    }
    this.setHeading(it, v.heading)
    this.drawTrail(id, it)
    this.kick()
  }

  record(id, lat, lon) {
    const pts = TRAILS.get(id) || []
    const p = pts[pts.length - 1]
    if (!p || p[0] !== lat || p[1] !== lon) pts.push([lat, lon])
    if (pts.length > TRAIL_N) pts.splice(0, pts.length - TRAIL_N)
    TRAILS.set(id, pts)
  }

  setHeading(it, heading, instant = false) {
    const h = Number(heading)
    if (Number.isFinite(h)) it.hdg = it.hdg == null ? h : it.hdg + wrap180(h - it.hdg)
    this.applyHeading(it, instant)
  }

  /** (Re)apply rotation; instant when Leaflet has just rebuilt the icon element (e.g. on select). */
  applyHeading(it, instant) {
    const el = it?.marker?.getElement?.()?.querySelector('.ship-marker-inner')
    if (!el || it.hdg == null) return
    if (instant) { el.style.transition = 'none'; el.style.transform = `rotate(${it.hdg}deg)`; void el.offsetWidth; el.style.transition = '' }
    else el.style.transform = `rotate(${it.hdg}deg)`
  }

  refreshIcon(id) { const it = this.items.get(id); if (it) this.applyHeading(it, true) }

  drawTrail(id, it) {
    it.group.clearLayers()
    it.head = null
    const raw = TRAILS.get(id) || []
    if (!raw.length) return
    // unwrap backwards from the drawn position so the trail never streaks across the map
    const pts = new Array(raw.length)
    let ref = it.cur[1]
    for (let i = raw.length - 1; i >= 0; i--) { const lo = ref + wrap180(raw[i][1] - ref); pts[i] = [raw[i][0], lo]; ref = lo }
    const n = pts.length
    for (let i = 1; i < n; i++) {
      const k = i / n
      L.polyline([pts[i - 1], pts[i]], { color: it.color, weight: 1 + 2 * k, opacity: 0.06 + 0.5 * k, interactive: false, lineCap: 'round', className: 'vessel-trail' }).addTo(it.group)
    }
    it.head = L.polyline([pts[n - 1], it.cur], { color: it.color, weight: 3, opacity: 0.6, interactive: false, lineCap: 'round', className: 'vessel-trail' }).addTo(it.group)
  }

  drop(id) {
    const it = this.items.get(id)
    if (!it) return
    it.group.remove()
    this.items.delete(id)
  }

  tick(t) {
    this.raf = 0
    if (!this.items.size) return
    this.raf = requestAnimationFrame(this.tick)
    let tweening = false
    this.items.forEach((it) => { if (it.from) tweening = true })
    if (!tweening && t - this.last < 250) return
    this.last = t
    this.items.forEach((it) => {
      if (!it.marker) return
      const el = Math.min(Math.max(0, (t - it.fixT) / 1000), 20)
      const tLat = it.fixLat + it.vLat * el
      const tLon = it.fixLon + it.vLon * el
      let pos
      if (it.from) {
        const k = Math.min(1, (t - it.t0) / TWEEN_MS)
        const e = easeInOut(k)
        pos = [it.from[0] + (tLat - it.from[0]) * e, it.from[1] + (tLon - it.from[1]) * e]
        if (k >= 1) it.from = null
      } else {
        pos = [tLat, tLon]
      }
      if (pos[0] === it.cur[0] && pos[1] === it.cur[1]) return
      it.cur = pos
      it.marker.setLatLng(pos)
      if (it.head) { const a = it.head.getLatLngs()[0]; it.head.setLatLngs([a, pos]) }
    })
  }
}

function VesselMarker({ v, selected, onVesselClick, glide }) {
  const ref = useRef(null)
  const { tokens } = useTheme()
  const [pos0] = useState(() => [v.lat, v.lon]) // stable: Leaflet must not snap; the glide moves it
  const risk = { high: tokens.danger, medium: tokens.warn, low: tokens.success }
  const color = risk[v.delay_risk] || tokens.accent
  const icon = shipIcon(color, selected, v.speed_kn, tokens.markerStroke)

  // Leaflet rebuilds the icon element when it changes (select / speed bucket) — re-apply the heading.
  // Child (Marker) effects run first, so the new element already exists here.
  useEffect(() => { glide.refreshIcon(v.id) }, [icon, glide, v.id])
  useEffect(() => { glide.fix(v.id, ref.current, v, color) }, [glide, v.id, v.lat, v.lon, v.heading, color]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => glide.drop(v.id), [glide, v.id])

  return (
    <Marker
      ref={ref}
      position={pos0}
      icon={icon}
      zIndexOffset={selected ? 1000 : 0}
      eventHandlers={onVesselClick ? { click: () => onVesselClick(v) } : undefined}
    >
      {v.mmsi ? (
        <Popup>
          <b>{v.name}</b> <span className="faint mono">MMSI {v.mmsi}</span><br />
          {v.ship_type} · {v.nav_status}<br />
          {fmt(v.speed_kn, 1)} kn · hdg {fmt(v.heading)}°{v.destination ? ` · to ${v.destination}` : ''}<br />
          <span className="faint">Live AIS · {fmtDate(v.updated_at)}</span>
        </Popup>
      ) : (
        <Popup>
          <b>{v.name}</b> <span className="faint mono">IMO {v.imo}</span><br />
          {v.origin} → {v.destination} · {STATUS_LABELS[v.status] || v.status}<br />
          {fmt(v.speed_kn, 1)} kn · hdg {fmt(v.heading)}°<br />
          ETA (pred.): {fmtDate(v.eta_predicted)}<br />
          Predicted delay: <b style={{ color }}>{fmt(v.predicted_delay_h, 1)} h</b>
        </Popup>
      )}
    </Marker>
  )
}

function VesselLayer({ vessels, selectedVesselId, onVesselClick }) {
  const map = useMap()
  const glideRef = useRef(null)
  if (!glideRef.current) glideRef.current = new Glide(map)
  const glide = glideRef.current
  useEffect(() => {
    glide.attach()
    const onVis = () => { if (document.visibilityState === 'visible') glide.kick() }
    document.addEventListener('visibilitychange', onVis)
    return () => { document.removeEventListener('visibilitychange', onVis); glide.detach() }
  }, [glide])
  return vessels.map((v) => (
    <VesselMarker key={v.id} v={v} selected={v.id === selectedVesselId} onVesselClick={onVesselClick} glide={glide} />
  ))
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
  const { tokens } = useTheme()
  const unwrapped = routes.map((r) => ({ ...r, path: unwrapPath(r.path) }))
  return (
    <MapContainer
      center={center} zoom={zoom} minZoom={2} worldCopyJump
      className="map" style={{ height }} scrollWheelZoom
    >
      <ThemedTiles />

      {unwrapped.map((r, i) => (
        <Polyline
          key={`r-${i}-${r.path.length}`}
          positions={r.path}
          pathOptions={{ color: r.color || tokens.accent, weight: r.weight || 2.5, opacity: r.opacity ?? 0.9, dashArray: r.dash, lineCap: 'round', lineJoin: 'round' }}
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
            key={`${p.code}-${hl ? 1 : 0}`}
            center={[p.lat, p.lon]}
            radius={hl ? 7 : 2.5 + c * 6}
            pathOptions={hl
              ? { color: tokens.markerStroke, weight: 2, opacity: 1, fillColor: tokens.accent, fillOpacity: 1, className: 'port-dot-hl' }
              : { color: tokens.accent, weight: 1, opacity: 0.7, fillColor: tokens.accent, fillOpacity: 0.15 + c * 0.35, className: 'port-dot' }}
          >
            <Tooltip direction="top">
              <b>{p.name}</b> ({p.code})<br />
              Congestion: {fmt((p.congestion_index || 0) * 100)}% · Avg wait {fmt(p.avg_wait_h, 1)} h
            </Tooltip>
          </CircleMarker>
        )
      })}

      <VesselLayer vessels={vessels} selectedVesselId={selectedVesselId} onVesselClick={onVesselClick} />

      {fitTo && <FitBounds paths={fitTo.map(unwrapPath)} />}
    </MapContainer>
  )
}

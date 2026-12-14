"""Free, key-less LIVE data feeds.

1. Live ship positions (AIS): Fintraffic's Digitraffic Marine API, the open AIS feed from the Finnish
   coastal AIS network (Baltic Sea / Gulf of Finland / Gulf of Bothnia). Every ship over 300 GT broadcasts
   its position by law; this feed republishes those messages within seconds, free and without a key.
   https://www.digitraffic.fi/en/marine-traffic/  ·  Licence: Creative Commons 4.0 BY (Fintraffic / digitraffic.fi)

2. Live sea state and wind: Open-Meteo Marine Weather API and Forecast API (free, no key). Wave heights come
   from wave models (ECMWF WAM, DWD EWAM / GWAM, MeteoFrance MFWAM) and currents from Copernicus/MeteoFrance
   ocean models, refreshed hourly.  https://open-meteo.com/en/docs/marine-weather-api  ·  Licence: CC BY 4.0

Both are cached in memory (ships 30 s, weather 15 min) so the website never hammers the providers.
If a provider is unreachable, the last good answer is served and marked `stale`.
"""
from __future__ import annotations

import math
import threading
import time
from datetime import datetime, timezone

import requests

from .. import config

HEADERS = {"Digitraffic-User": "LogiChain-Maritime/1.0", "Accept-Encoding": "gzip",
           "User-Agent": "LogiChain-Maritime/1.0 (student project)"}

AIS_SOURCE = {
    "name": "Fintraffic Digitraffic Marine — live AIS (Finnish coastal stations)",
    "url": "https://www.digitraffic.fi/en/marine-traffic/",
    "licence": "CC BY 4.0 · Source: Fintraffic / digitraffic.fi",
    "coverage": "Baltic Sea, Gulf of Finland and Gulf of Bothnia",
}
WEATHER_SOURCE = {
    "name": "Open-Meteo Marine Weather + Forecast API",
    "url": "https://open-meteo.com/en/docs/marine-weather-api",
    "licence": "CC BY 4.0 · Weather data by Open-Meteo.com",
    "coverage": "Global oceans, hourly",
}

SHIPS_TTL_S = 30
VESSEL_META_TTL_S = 600
WEATHER_TTL_S = 900
FRESH_MAX_AGE_S = 30 * 60       # ignore positions older than 30 minutes
MOVING_MIN_KN = 0.5
MAX_SHIP_KN = 50

# ITU-R M.1371 navigational status codes
NAV_STATUS = {
    0: "Under way using engine", 1: "At anchor", 2: "Not under command", 3: "Restricted manoeuvrability",
    4: "Constrained by draught", 5: "Moored", 6: "Aground", 7: "Engaged in fishing",
    8: "Under way sailing", 14: "AIS-SART active", 15: "Not defined",
}


def ship_type_label(code: int | None) -> str:
    """AIS ship-type code (first digit = category) to a readable label."""
    if code is None:
        return "Unknown"
    c = int(code)
    if 70 <= c <= 79:
        return "Cargo"
    if 80 <= c <= 89:
        return "Tanker"
    if 60 <= c <= 69:
        return "Passenger"
    if c in (31, 32, 52):
        return "Tug / towing"
    if c == 30:
        return "Fishing"
    if c in (36, 37):
        return "Sailing / pleasure"
    if c in (50, 51, 53, 54, 55, 58, 59):
        return "Service (pilot, SAR, port)"
    if 40 <= c <= 49:
        return "High-speed craft"
    return "Other"


# ----------------------------------------------------------------------------- tiny TTL cache
_cache: dict[str, tuple[float, object]] = {}
_lock = threading.Lock()


def _cached(key: str, ttl: float, fetch):
    """Return (value, fetched_at, stale). Serves the last good value if the provider fails."""
    now = time.time()
    with _lock:
        hit = _cache.get(key)
    if hit and now - hit[0] < ttl:
        return hit[1], hit[0], False
    try:
        val = fetch()
    except Exception:
        if hit:
            return hit[1], hit[0], True
        raise
    with _lock:
        _cache[key] = (now, val)
    return val, now, False


def clear_cache():
    with _lock:
        _cache.clear()


def _get_json(url: str, params: dict | None = None, timeout: float = 20):
    r = requests.get(url, params=params, headers=HEADERS, timeout=timeout)
    r.raise_for_status()
    return r.json()


class LiveDataUnavailable(RuntimeError):
    """Raised when a live provider can't be reached and nothing is cached."""


# ----------------------------------------------------------------------------- live ships (AIS)
def _fetch_locations():
    return _get_json(f"{config.DIGITRAFFIC_URL}/api/ais/v1/locations")


def _fetch_vessels():
    return {v["mmsi"]: v for v in _get_json(f"{config.DIGITRAFFIC_URL}/api/ais/v1/vessels")}


def _iso(ms: float | None):
    if not ms:
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat()


def live_ships(moving_only: bool = True, limit: int = 600, ship_type: str | None = None) -> dict:
    """Current positions of real ships, joined with their static AIS data (name, type, destination)."""
    if not config.LIVE_DATA:
        raise LiveDataUnavailable("Live data is switched off (LIVE_DATA=0 in backend/.env)")
    try:
        locs, fetched_at, stale = _cached("ais:locations", SHIPS_TTL_S, _fetch_locations)
    except Exception as e:
        raise LiveDataUnavailable(f"Live AIS feed unreachable: {e}") from e
    try:
        meta, _, _ = _cached("ais:vessels", VESSEL_META_TTL_S, _fetch_vessels)
    except Exception:
        meta = {}

    now_ms = time.time() * 1000
    ships, total_fresh = [], 0
    for f in locs.get("features", []):
        p = f.get("properties", {})
        lon, lat = (f.get("geometry") or {}).get("coordinates", [None, None])[:2]
        ts = p.get("timestampExternal")
        if lat is None or lon is None or not ts or now_ms - ts > FRESH_MAX_AGE_S * 1000:
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        sog = float(p.get("sog") or 0)
        if sog > MAX_SHIP_KN:      # 102.3 = "not available"; >50 kn are SAR aircraft or bad fixes
            continue
        total_fresh += 1
        if moving_only and sog < MOVING_MIN_KN:
            continue
        m = meta.get(p.get("mmsi") or f.get("mmsi"), {})
        stype = ship_type_label(m.get("shipType"))
        if ship_type and stype.lower() != ship_type.lower():
            continue
        heading = p.get("heading")
        cog = p.get("cog")
        if heading is None or heading == 511:           # 511 = heading not available
            heading = cog if cog is not None and cog < 360 else 0
        mmsi = int(p.get("mmsi") or f.get("mmsi"))
        draught = m.get("draught")
        ships.append({
            "id": f"ais-{mmsi}",
            "mmsi": mmsi,
            "imo": m.get("imo") or None,
            "name": (m.get("name") or f"MMSI {mmsi}").strip(),
            "call_sign": m.get("callSign"),
            "ship_type": stype,
            "ship_type_code": m.get("shipType"),
            "destination": (m.get("destination") or "").strip() or None,
            "draught_m": round(draught / 10, 1) if draught else None,
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "speed_kn": round(sog, 1),
            "course": cog,
            "heading": heading,
            "nav_status": NAV_STATUS.get(p.get("navStat"), "Unknown"),
            "updated_at": _iso(ts),
            "age_s": round((now_ms - ts) / 1000),
        })
    ships.sort(key=lambda s: (-s["speed_kn"], s["name"]))
    return {
        "live": True,
        "stale": stale,
        "fetched_at": _iso(fetched_at * 1000),
        "data_updated": locs.get("dataUpdatedTime"),
        "total_fresh": total_fresh,
        "count": min(len(ships), limit),
        "ships": ships[:limit],
        "source": AIS_SOURCE,
    }


# ----------------------------------------------------------------------------- live sea state
MARINE_VARS = "wave_height,wave_period,wave_direction,swell_wave_height,ocean_current_velocity,ocean_current_direction"
WIND_VARS = "wind_speed_10m,wind_direction_10m"


def _grid(x: float) -> float:
    """Round to a 0.25° grid so nearby requests share a cache entry (wave models are ~5–25 km anyway)."""
    return round(round(x * 4) / 4, 2)


def _fetch_sea(points: tuple[tuple[float, float], ...]):
    lats = ",".join(str(p[0]) for p in points)
    lons = ",".join(str(p[1]) for p in points)
    marine = _get_json(config.OPEN_METEO_MARINE_URL,
                       {"latitude": lats, "longitude": lons, "current": MARINE_VARS, "cell_selection": "sea"})
    wind = _get_json(config.OPEN_METEO_FORECAST_URL,
                     {"latitude": lats, "longitude": lons, "current": WIND_VARS, "wind_speed_unit": "kn"})
    if isinstance(marine, dict):
        marine = [marine]
    if isinstance(wind, dict):
        wind = [wind]
    out = []
    for (lat, lon), m, w in zip(points, marine, wind):
        mc, wc = m.get("current", {}), w.get("current", {})
        cur_kmh = mc.get("ocean_current_velocity")
        out.append({
            "lat": lat, "lon": lon,
            "time": mc.get("time") or wc.get("time"),
            "wave_height_m": mc.get("wave_height"),
            "wave_period_s": mc.get("wave_period"),
            "wave_direction_deg": mc.get("wave_direction"),
            "swell_height_m": mc.get("swell_wave_height"),
            "current_kn": round(cur_kmh / 1.852, 2) if cur_kmh is not None else None,
            "current_direction_deg": mc.get("ocean_current_direction"),   # direction the current flows towards
            "wind_kn": wc.get("wind_speed_10m"),
            "wind_direction_deg": wc.get("wind_direction_10m"),          # direction the wind comes from
        })
    return out


def sea_state_many(points: list[tuple[float, float]]) -> tuple[list[dict], bool]:
    """Live sea state for many points (one provider call per uncached batch). Returns (rows, stale)."""
    if not config.LIVE_DATA:
        raise LiveDataUnavailable("Live data is switched off (LIVE_DATA=0 in backend/.env)")
    grid = tuple((_grid(a), _grid(b)) for a, b in points)
    key = "sea:" + ";".join(f"{a},{b}" for a, b in grid)
    try:
        rows, _, stale = _cached(key, WEATHER_TTL_S, lambda: _fetch_sea(grid))
    except Exception as e:
        raise LiveDataUnavailable(f"Live weather feed unreachable: {e}") from e
    return rows, stale


def sea_state(lat: float, lon: float) -> dict:
    rows, stale = sea_state_many([(lat, lon)])
    row = dict(rows[0])
    row["sea_condition"] = sea_condition(row.get("wave_height_m"))
    return {"live": True, "stale": stale, **row, "source": WEATHER_SOURCE}


def sea_condition(hs: float | None) -> str:
    """WMO sea-state code from significant wave height."""
    if hs is None:
        return "No sea data (land or ice)"
    for limit, name in ((0.1, "Calm"), (0.5, "Smooth"), (1.25, "Slight"), (2.5, "Moderate"), (4, "Rough"),
                        (6, "Very rough"), (9, "High"), (14, "Very high")):
        if hs <= limit:
            return name
    return "Phenomenal"


def speed_loss_fraction(hs: float | None) -> float:
    """Involuntary speed loss of a large merchant ship in head/bow seas, as a fraction of calm-water speed.

    A deliberately simple, conservative rule of thumb in the spirit of Kwon's (2008) method: little loss below
    ~2 m significant wave height, rising steeply above 4 m. It is an estimate for planning, not a hydrodynamic model.
    """
    if hs is None or hs < 2:
        return 0.0
    if hs < 3:
        return 0.03
    if hs < 4:
        return 0.07
    if hs < 6:
        return 0.15
    return 0.25


def route_weather(path: list[list[float]], speed_kn: float = 16.0, samples: int = 16) -> dict:
    """Sample live sea conditions along a route and estimate the weather delay.

    For each of `samples` equal legs: speed through water = service speed × (1 − wave speed loss); speed over
    ground adds the current component along the leg's bearing. Delay = Σ leg time at that speed − Σ calm time.
    """
    from . import routing  # local import: routing pulls in searoute

    if len(path) < 2:
        raise ValueError("Route path needs at least two points")
    samples = max(4, min(int(samples), 40))
    total_nm = sum(routing.haversine_nm(a, b) for a, b in zip(path, path[1:]))
    if total_nm <= 0:
        raise ValueError("Route has zero length")
    mids = [routing.interpolate(path, (i + 0.5) / samples) for i in range(samples)]
    rows, stale = sea_state_many([(round(m[0], 3), round(m[1], 3)) for m in mids])

    leg_nm = total_nm / samples
    calm_h = total_nm / speed_kn
    actual_h, points = 0.0, []
    for (lat, lon, bearing), r in zip(mids, rows):
        loss = speed_loss_fraction(r.get("wave_height_m"))
        along = 0.0
        if r.get("current_kn") is not None and r.get("current_direction_deg") is not None:
            along = r["current_kn"] * math.cos(math.radians(r["current_direction_deg"] - bearing))
        sog = max(speed_kn * (1 - loss) + along, speed_kn * 0.4)
        actual_h += leg_nm / sog
        points.append({**r, "lat": round(lat, 3), "lon": round(lon, 3), "bearing": bearing,
                       "fraction": None, "speed_loss_pct": round(loss * 100, 1),
                       "current_along_kn": round(along, 2), "speed_over_ground_kn": round(sog, 2),
                       "sea_condition": sea_condition(r.get("wave_height_m"))})
    for i, p in enumerate(points):
        p["fraction"] = round((i + 0.5) / samples, 4)
    waves = [p["wave_height_m"] for p in points if p["wave_height_m"] is not None]
    winds = [p["wind_kn"] for p in points if p["wind_kn"] is not None]
    delay_h = actual_h - calm_h
    worst = max(waves) if waves else None
    return {
        "live": True,
        "stale": stale,
        "speed_kn": speed_kn,
        "distance_nm": round(total_nm, 1),
        "calm_water_hours": round(calm_h, 1),
        "weather_adjusted_hours": round(actual_h, 1),
        "weather_delay_h": round(delay_h, 1),
        "max_wave_m": worst,
        "mean_wave_m": round(sum(waves) / len(waves), 2) if waves else None,
        "max_wind_kn": max(winds) if winds else None,
        "worst_sea": sea_condition(worst),
        "risk": "high" if (worst or 0) >= 6 else "medium" if (worst or 0) >= 4 else "low",
        "points": points,
        "method": "Live wave height → involuntary speed loss (rule of thumb); live surface current added along each leg. "
                  "Conditions are 'now', applied to the whole voyage, so this is a snapshot estimate.",
        "source": WEATHER_SOURCE,
    }

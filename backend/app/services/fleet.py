"""Live fleet simulator (stand-in for an AIS feed).

Each vessel sails its rotation  origin → destination → origin  along the real sea-lane
path, with port stays in between. Positions are a pure function of the clock, so every
API call sees ships move (time is accelerated by SIM_SPEEDUP). Weather severity is a
deterministic field of storm waves + seasonal regimes. The delay model is run for every
vessel on each request using its *current* conditions.
"""
from __future__ import annotations

import math
import time
from datetime import datetime, timedelta, timezone

from ..config import CO2_PER_T_FUEL, SIM_SPEEDUP
from ..reference_data import PORT_INDEX, PORTS
from . import routing

SERVER_START = time.time()
PORT_STAY_H = 20.0


def port_congestion(code: str, now: float | None = None) -> float:
    """Base congestion with a gentle weekly wave (berth demand cycle)."""
    now = now or time.time()
    base = PORT_INDEX[code][5]
    day = now / 86400 * SIM_SPEEDUP / 6
    phase = (sum(map(ord, code)) % 7)
    return round(min(0.98, max(0.05, base + 0.08 * math.sin(2 * math.pi * (day + phase) / 7))), 3)


def live_ports():
    now = time.time()
    out = []
    for code, name, country, lat, lon, cong, wait in PORTS:
        c = port_congestion(code, now)
        out.append({"code": code, "name": name, "country": country, "lat": lat, "lon": lon,
                    "congestion_index": c, "avg_wait_h": round(wait * (c / cong), 1)})
    return out


def weather_severity(lat: float, lon: float, month: int, t: float | None = None) -> float:
    t = (t or time.time()) * SIM_SPEEDUP / 3600  # simulated hours
    w = 0.22
    if month in (6, 7, 8, 9) and 0 < lat < 25 and 50 < lon < 100:
        w += 0.30  # SW monsoon over Arabian Sea / Bay of Bengal
    if month in (12, 1, 2) and lat > 35 and (lon < -20 or lon > 140 or lon < -140):
        w += 0.30  # winter storms N Atlantic / N Pacific
    if month in (12, 1, 2, 6, 7, 8) and lat < -35:
        w += 0.20  # Southern Ocean / Cape rollers
    if month in (8, 9, 10) and 10 < lat < 30 and 110 < lon < 150:
        w += 0.25  # typhoon season
    storm = math.sin(lat / 6 + t / 30) * math.cos(lon / 9 - t / 45)
    w += 0.22 * max(0.0, storm)
    return round(min(0.97, max(0.02, w)), 3)


def _voyage(v):
    r = routing.sea_route(v.origin, v.destination)
    hours = r["distance_nm"] / v.service_speed_kn
    return r, hours


def vessel_state(v, now: float | None = None, with_route=False) -> dict:
    now = now or time.time()
    r, leg_h = _voyage(v)
    cycle_h = 2 * leg_h + 2 * PORT_STAY_H
    elapsed = (v.progress0 * cycle_h + (now - SERVER_START) * SIM_SPEEDUP / 3600) % cycle_h
    path = r["path"]
    if elapsed < leg_h:
        phase, frac, origin, dest, p = "leg", elapsed / leg_h, v.origin, v.destination, path
        leg_elapsed = elapsed
    elif elapsed < leg_h + PORT_STAY_H:
        phase, frac, origin, dest, p = "port", 1.0, v.origin, v.destination, path
        leg_elapsed = leg_h
    elif elapsed < 2 * leg_h + PORT_STAY_H:
        leg_elapsed = elapsed - leg_h - PORT_STAY_H
        phase, frac, origin, dest, p = "leg", leg_elapsed / leg_h, v.destination, v.origin, path[::-1]
    else:
        phase, frac, origin, dest, p = "port", 1.0, v.destination, v.origin, path[::-1]
        leg_elapsed = leg_h
    lat, lon, heading = routing.interpolate(p, frac)
    now_dt = datetime.fromtimestamp(now, timezone.utc)
    departed = now_dt - timedelta(hours=leg_elapsed)
    eta_sched = departed + timedelta(hours=leg_h)
    dest_cong = port_congestion(dest, now)
    if phase == "port":
        status, speed = "at_port", 0.0
    elif frac > 0.97 and dest_cong > 0.5:
        status, speed = "anchored", 0.3
    else:
        status = "underway"
        speed = round(v.service_speed_kn * (0.94 + 0.08 * math.sin(now / 50 + v.id)), 1)
    ws = weather_severity(lat, lon, departed.month, now)
    state = {
        "id": v.id, "imo": v.imo, "name": v.name, "type": v.type, "teu_capacity": v.teu_capacity,
        "age_years": v.age_years, "lat": round(lat, 4), "lon": round(lon, 4), "speed_kn": speed,
        "heading": heading, "status": status, "origin": origin, "destination": dest,
        "origin_name": PORT_INDEX[origin][1], "destination_name": PORT_INDEX[dest][1],
        "departed_at": departed.isoformat().replace("+00:00", "Z"),
        "eta_scheduled": eta_sched.isoformat().replace("+00:00", "Z"),
        "progress": round(frac, 4), "distance_nm": round(r["distance_nm"], 1), "weather_severity": ws,
        "route_name": routing.route_name(r["passages"]),
        "_features": dict(origin=origin, destination=dest, distance_nm=r["distance_nm"],
                          via=routing.route_via_category(r["passages"]), red_sea="babalmandab" in r["passages"],
                          vessel_type=v.type, teu_capacity=v.teu_capacity, vessel_age_years=v.age_years,
                          speed_kn=v.service_speed_kn, month=departed.month, weather_severity=ws,
                          origin_congestion=port_congestion(origin, now), dest_congestion=dest_cong),
        "_eta_sched_dt": eta_sched,
    }
    if with_route:
        state["route"] = [list(pt) for pt in p]
    return state


def fleet_states(vessels, with_route=False) -> list[dict]:
    from ml.synth import build_features
    from .eta_model import predict_many, risk_level

    now = time.time()
    states = [vessel_state(v, now, with_route) for v in vessels]
    if not states:
        return []
    preds = predict_many([build_features(**s["_features"]) for s in states])
    for s, d in zip(states, preds):
        d = float(d)
        if s["status"] == "at_port":
            d = max(0.0, d * 0.15)  # residual delay from berth operations
        else:
            d = d * (1 - 0.45 * s["progress"]) if d > 0 else d  # part of the delay already absorbed
        s["predicted_delay_h"] = round(d, 1)
        s["delay_risk"] = risk_level(d)
        s["eta_predicted"] = (s.pop("_eta_sched_dt") + timedelta(hours=d)).isoformat().replace("+00:00", "Z")
        s.pop("_features")
    return states


def daily_fuel_t(state) -> float:
    _, f_design_v, aux, _ = routing._profile(state["type"], state["teu_capacity"])
    v_design = routing.VESSEL_PROFILES.get(state["type"], routing.VESSEL_PROFILES["container"])[0]
    return f_design_v * (state["speed_kn"] / v_design) ** 3 + aux


def co2_30d(states) -> float:
    return round(sum(daily_fuel_t(s) * 30 * CO2_PER_T_FUEL for s in states), 1)

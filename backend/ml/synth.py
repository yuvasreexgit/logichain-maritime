"""Synthetic-but-realistic training data generators.

Real AIS voyage archives (NOAA MarineCadastre, Danish Maritime Authority) are many GB and
need heavy cleaning, so for a reproducible project we generate voyages whose delay
mechanics follow documented industry drivers:

* port congestion / berth waiting (quadratic in congestion index)      [Sea-Intelligence GLP reports]
* weather exposure grows with distance and storm severity               [Beaufort / routing studies]
* Indian-Ocean SW monsoon (Jun-Sep) and N-Atlantic/N-Pacific winter storms
* peak season (Aug-Oct) and Chinese New Year (Feb) disruption at Chinese ports
* canal queues (Suez) and Panama drought draft restrictions (Jan-May)
* Red Sea security delays on Bab-el-Mandeb routings
* vessel age (breakdowns) and ship size (longer port operations)
* random disruptions (strikes, breakdowns) that are *not* predictable from features

`ml/README.md` explains how to swap in real AIS data with the same feature schema.
"""
from __future__ import annotations

import json
import math
import zlib
from datetime import date, timedelta

import numpy as np
import pandas as pd

from app.config import DATA_DIR
from app.reference_data import PORTS

VESSEL_TYPES = ["container", "tanker", "bulker", "reefer", "roro"]
ROUTE_VIA = ["direct", "suez", "cape", "panama"]
CHINA = {"CNSHA", "CNNGB", "HKHKG"}
INDIAN_OCEAN = {"INNSA", "INMUN", "INMAA", "LKCMB", "AEJEA", "SGSIN", "ZADUR"}
NORTH = {"NLRTM", "DEHAM", "BEANR", "GBFXT", "USNYC", "KRPUS", "JPTYO", "CNSHA", "CNNGB", "USLAX"}

FEATURES = [
    "distance_nm", "via_suez", "via_cape", "via_panama", "red_sea", "vessel_type_code", "teu_capacity",
    "vessel_age_years", "speed_kn", "month_sin", "month_cos", "weather_severity",
    "origin_congestion", "dest_congestion", "monsoon_exposure", "winter_exposure", "peak_season",
    "cny_exposure",
]
FEATURE_LABELS = {
    "distance_nm": "Voyage distance", "via_suez": "Suez routing", "via_cape": "Cape routing",
    "via_panama": "Panama routing", "red_sea": "Red Sea transit", "vessel_type_code": "Vessel type",
    "teu_capacity": "Ship size (TEU)", "vessel_age_years": "Vessel age", "speed_kn": "Service speed",
    "month_sin": "Season", "month_cos": "Season", "weather_severity": "Weather severity",
    "origin_congestion": "Origin port congestion", "dest_congestion": "Destination port congestion",
    "monsoon_exposure": "Monsoon exposure", "winter_exposure": "Winter storm exposure",
    "peak_season": "Peak season", "cny_exposure": "Chinese New Year",
}


def route_table(force: bool = False) -> list[dict]:
    """Distances/passages for every port pair (cached to JSON – computing takes ~30 s)."""
    from app.services.routing import route_via_category, sea_route

    path = DATA_DIR / "route_table.json"
    if path.exists() and not force:
        return json.loads(path.read_text())
    rows = []
    codes = [p[0] for p in PORTS]
    for o in codes:
        for d in codes:
            if o == d:
                continue
            for restr in [(), ("babalmandab", "suez")]:
                r = sea_route(o, d, restr)
                if not r:
                    continue
                rows.append({"origin": o, "destination": d, "distance_nm": round(r["distance_nm"], 1),
                             "via": route_via_category(r["passages"]),
                             "red_sea": int("babalmandab" in r["passages"])})
    # dedupe identical alternatives
    uniq = {(r["origin"], r["destination"], r["via"], round(r["distance_nm"])): r for r in rows}
    rows = list(uniq.values())
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rows))
    return rows


def build_features(origin, destination, distance_nm, via, red_sea, vessel_type, teu_capacity,
                   vessel_age_years, speed_kn, month, weather_severity, origin_congestion, dest_congestion):
    io = origin in INDIAN_OCEAN or destination in INDIAN_OCEAN or via in ("suez", "cape")
    north = origin in NORTH or destination in NORTH
    return {
        "distance_nm": distance_nm,
        "via_suez": int(via == "suez"), "via_cape": int(via == "cape"), "via_panama": int(via == "panama"),
        "red_sea": int(red_sea),
        "vessel_type_code": VESSEL_TYPES.index(vessel_type) if vessel_type in VESSEL_TYPES else 0,
        "teu_capacity": teu_capacity, "vessel_age_years": vessel_age_years, "speed_kn": speed_kn,
        "month_sin": math.sin(2 * math.pi * month / 12), "month_cos": math.cos(2 * math.pi * month / 12),
        "weather_severity": weather_severity, "origin_congestion": origin_congestion,
        "dest_congestion": dest_congestion,
        "monsoon_exposure": float(io and month in (6, 7, 8, 9)),
        "winter_exposure": float(north and month in (12, 1, 2)),
        "peak_season": float(month in (8, 9, 10)),
        "cny_exposure": float(origin in CHINA and month == 2),
    }


def true_delay_hours(f: dict, rng: np.random.Generator) -> float:
    """Ground-truth generative process for schedule delay (hours, negative = early)."""
    d = 0.0
    d += 22 * f["origin_congestion"] ** 2 + 34 * f["dest_congestion"] ** 2          # berth waiting
    d += f["distance_nm"] / 1000 * 3.8 * f["weather_severity"] ** 1.5               # weather exposure
    d += f["monsoon_exposure"] * (3 + 11 * f["weather_severity"])                   # SW monsoon
    d += f["winter_exposure"] * (3 + 12 * f["weather_severity"])                    # winter storms
    d += f["peak_season"] * 10 * f["dest_congestion"]                               # peak season
    d += f["cny_exposure"] * 14                                                     # CNY
    d += f["via_suez"] * rng.gamma(2, 3)                                            # canal convoy queue
    d += f["via_panama"] * rng.gamma(2, 4) * (1.8 if f["month_cos"] > 0.4 else 1.0)  # drought months
    d += f["red_sea"] * 8                                                           # security waits
    d += 0.7 * max(0, f["vessel_age_years"] - 10)                                   # breakdowns
    d += f["teu_capacity"] / 5000                                                   # port ops
    d -= 1.1 * (f["speed_kn"] - 16)                                                 # recovery margin
    d += rng.normal(0, 4)                                                           # noise
    if rng.random() < 0.04:                                                         # strikes, breakdowns
        d += rng.uniform(24, 96)
    return max(-12.0, d)


def generate_voyages(n: int = 24000, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    routes = route_table()
    cong = {p[0]: p[5] for p in PORTS}
    rows = []
    for _ in range(n):
        r = routes[rng.integers(len(routes))]
        vt = rng.choice(VESSEL_TYPES, p=[0.62, 0.12, 0.14, 0.07, 0.05])
        teu = int(rng.choice([2500, 4250, 6600, 8500, 11000, 14000, 18000, 20000])) if vt == "container" else (
            int(rng.choice([800, 1200])) if vt == "reefer" else 0)
        month = int(rng.integers(1, 13))
        f = build_features(
            r["origin"], r["destination"], r["distance_nm"], r["via"], r["red_sea"], vt, teu,
            int(rng.integers(1, 25)), float(rng.uniform(12, 20)), month,
            float(np.clip(rng.beta(2, 4) + (0.15 if month in (1, 2, 7, 8, 12) else 0), 0, 1)),
            float(np.clip(cong[r["origin"]] + rng.normal(0, 0.15), 0, 1)),
            float(np.clip(cong[r["destination"]] + rng.normal(0, 0.15), 0, 1)),
        )
        f["delay_h"] = true_delay_hours(f, rng)
        rows.append(f)
    return pd.DataFrame(rows)


# ---------------- Container demand (TEU / week) ----------------
LANES = [
    ("CNSHA", "NLRTM", 21000, 0.020), ("CNSHA", "USLAX", 26000, 0.035), ("KRPUS", "USLAX", 9500, 0.030),
    ("INNSA", "NLRTM", 7800, 0.070), ("SGSIN", "AEJEA", 6200, 0.050), ("CNSHA", "BRSSZ", 4100, 0.060),
    ("INNSA", "USNYC", 5200, 0.080),
]


def lane_series(origin, destination, base, growth, weeks=156, end: date | None = None, seed=7):
    """Weekly TEU volumes with trend, peak season, CNY dip, Red-Sea shock and noise."""
    rng = np.random.default_rng(zlib.crc32(f"{origin}-{destination}-{seed}".encode()))  # stable across processes
    end = end or date.today()
    end = end - timedelta(days=end.weekday())  # Monday of current week
    start = end - timedelta(weeks=weeks - 1)
    out = []
    for i in range(weeks):
        wk = start + timedelta(weeks=i)
        t = i / 52
        doy = wk.timetuple().tm_yday
        v = base * (1 + growth) ** t
        v *= 1 + 0.14 * math.exp(-((doy - 255) / 35) ** 2)          # Aug-Oct peak season
        v *= 1 + 0.06 * math.sin(2 * math.pi * (doy - 80) / 365)   # mild annual cycle
        if origin in CHINA and 20 <= doy <= 52:
            v *= 1 - 0.28 * math.exp(-((doy - 38) / 8) ** 2)        # Chinese New Year shutdown
        if destination in {"NLRTM", "DEHAM", "BEANR", "USNYC"} and origin in INDIAN_OCEAN | CHINA:
            if wk.year == 2024 and 1 <= wk.month <= 4:
                v *= 0.9                                            # Red Sea diversion shock
        v *= 1 + rng.normal(0, 0.035)
        out.append({"week": wk.isoformat(), "teu": round(v)})
    return out

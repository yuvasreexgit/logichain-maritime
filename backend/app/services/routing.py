"""Voyage optimization engine.

* Sea-lane geometry: `searoute` (shortest path on the Eurostat/Oak Ridge global maritime
  network — a graph of real shipping lanes), with chokepoint restrictions to generate
  genuinely different alternatives (Suez vs Cape of Good Hope, Panama vs Suez, ...).
* Fuel: Admiralty cubic law  F(v) = F_design * (v / v_design)^3  + auxiliary consumption.
* CO2: IMO emission factor 3.114 t CO2 per t fuel.
* Cost: bunkers + canal tolls + time-charter hire + war-risk insurance surcharges.
* Multi-port rotation: Google OR-Tools routing solver (TSP with fixed start / open end).
"""
from __future__ import annotations

import math
from functools import lru_cache

import searoute as sr

from ..config import CO2_PER_T_FUEL, FUEL_PRICE_USD_T
from ..reference_data import PORT_INDEX

PASSAGE_LABELS = {
    "suez": "Suez Canal", "babalmandab": "Bab-el-Mandeb (Red Sea)", "panama": "Panama Canal",
    "malacca": "Strait of Malacca", "gibraltar": "Strait of Gibraltar", "ormuz": "Strait of Hormuz",
    "sunda": "Sunda Strait", "bosporus": "Bosporus", "cape": "Cape of Good Hope", "horn": "Cape Horn",
}
AVOID_MAP = {
    "suez": ["suez"], "red_sea": ["babalmandab", "suez"], "panama": ["panama"], "malacca": ["malacca"],
}
# Risk contribution per traversed passage (0..1). Red Sea reflects the 2024-26 security situation.
PASSAGE_RISK = {"babalmandab": 0.45, "suez": 0.05, "panama": 0.12, "malacca": 0.08, "ormuz": 0.25,
                "cape": 0.15, "horn": 0.25, "sunda": 0.05, "gibraltar": 0.0, "bosporus": 0.05}
# Extra waiting / transit time at chokepoints (days)
PASSAGE_DELAY_D = {"suez": 1.0, "panama": 1.5, "malacca": 0.2, "babalmandab": 0.3}

VESSEL_PROFILES = {
    #             design speed, base design fuel t/day, aux t/day, charter USD/day base
    "container": (22.0, None, 5.0, None),
    "tanker":    (15.0, 62.0, 4.0, 38000),
    "bulker":    (14.5, 45.0, 3.0, 22000),
    "reefer":    (20.0, 42.0, 6.0, 26000),
    "roro":      (19.0, 50.0, 5.0, 30000),
}
NEOPANAMAX_MAX_TEU = 15000


def port(code: str):
    p = PORT_INDEX.get(code)
    if not p:
        raise ValueError(f"Unknown port code '{code}'")
    return p


def _profile(vessel_type: str, teu: int):
    v_design, f_design, aux, charter = VESSEL_PROFILES.get(vessel_type, VESSEL_PROFILES["container"])
    teu = teu or 0
    if f_design is None:  # container ship: size-dependent
        teu = teu or 8000
        f_design = 30 + 0.0125 * teu
        charter = 12000 + 2.4 * teu
    return v_design, f_design, aux, charter


@lru_cache(maxsize=4096)
def _sea_route(o: str, d: str, restrictions: tuple[str, ...]):
    po, pd = port(o), port(d)
    feat = sr.searoute([po[4], po[3]], [pd[4], pd[3]], units="naut",
                       restrictions=list(restrictions) + ["northwest"], return_passages=True,
                       append_orig_dest=True)
    length = feat.properties.get("length", float("inf"))
    if not length or math.isinf(length):
        return None
    coords = feat.geometry["coordinates"]
    path = tuple((round(c[1], 4), round(c[0], 4)) for c in coords)
    passages = list(feat.properties.get("traversed_passages") or [])
    if any(lat < -30 and 10 < lon < 35 for lat, lon in path):
        passages.append("cape")
    if any(lat < -52 and -75 < lon < -60 for lat, lon in path):
        passages.append("horn")
    return {"distance_nm": float(length), "path": path, "passages": tuple(sorted(set(passages)))}


def sea_route(o: str, d: str, restrictions=()):
    return _sea_route(o, d, tuple(sorted(set(restrictions))))


def route_name(passages) -> str:
    if "suez" in passages:
        return "Via Suez Canal"
    if "panama" in passages:
        return "Via Panama Canal"
    if "cape" in passages:
        return "Via Cape of Good Hope"
    if "horn" in passages:
        return "Via Cape Horn"
    if "sunda" in passages and "malacca" not in passages:
        return "Via Sunda Strait"
    if "malacca" in passages:
        return "Via Strait of Malacca"
    return "Direct ocean route"


def route_via_category(passages) -> str:
    """Coarse route category used as an ML feature."""
    if "suez" in passages:
        return "suez"
    if "panama" in passages:
        return "panama"
    if "cape" in passages or "horn" in passages:
        return "cape"
    return "direct"


def voyage_economics(distance_nm, passages, vessel_type="container", teu=8000, speed_kn=16.0):
    v_design, f_design, aux, charter = _profile(vessel_type, teu)
    speed_kn = max(8.0, min(speed_kn, v_design + 2))
    sea_days = distance_nm / (speed_kn * 24)
    extra_days = sum(PASSAGE_DELAY_D.get(p, 0) for p in passages)
    duration_days = sea_days + extra_days
    main_fuel_day = f_design * (speed_kn / v_design) ** 3
    fuel_t = sea_days * (main_fuel_day + aux) + extra_days * aux
    co2_t = fuel_t * CO2_PER_T_FUEL
    fuel_cost = fuel_t * FUEL_PRICE_USD_T
    size = teu or 6000
    canal = 0.0
    if "suez" in passages:
        canal += 50000 + 32 * size
    if "panama" in passages:
        canal += 40000 + 55 * size
    war_risk = 0.0
    if "babalmandab" in passages:
        war_risk = 180000 + 12 * size  # additional war-risk premium (Red Sea)
    hire = duration_days * charter
    total = fuel_cost + canal + hire + war_risk
    risk = min(0.95, 0.08 + sum(PASSAGE_RISK.get(p, 0) for p in passages) + min(distance_nm / 60000, 0.15))
    return {
        "distance_nm": round(distance_nm, 1),
        "duration_days": round(duration_days, 2),
        "fuel_t": round(fuel_t, 1),
        "co2_t": round(co2_t, 1),
        "fuel_cost_usd": round(fuel_cost),
        "canal_fees_usd": round(canal),
        "charter_cost_usd": round(hire),
        "war_risk_usd": round(war_risk),
        "total_cost_usd": round(total),
        "risk_score": round(risk, 3),
    }


OBJECTIVE_WEIGHTS = {
    "balanced": {"duration_days": 0.3, "total_cost_usd": 0.3, "co2_t": 0.2, "risk_score": 0.2},
    "time":     {"duration_days": 0.7, "total_cost_usd": 0.1, "co2_t": 0.1, "risk_score": 0.1},
    "cost":     {"duration_days": 0.1, "total_cost_usd": 0.7, "co2_t": 0.1, "risk_score": 0.1},
    "co2":      {"duration_days": 0.1, "total_cost_usd": 0.1, "co2_t": 0.7, "risk_score": 0.1},
}

CANDIDATE_RESTRICTIONS = [
    (), ("suez",), ("babalmandab", "suez"), ("panama",), ("malacca",), ("panama", "suez", "babalmandab"),
]


def optimize(origin, destination, vessel_type="container", teu_capacity=8000, speed_kn=16.0,
             objective="balanced", avoid=None):
    if origin == destination:
        raise ValueError("Origin and destination must differ")
    base_restr = [r for a in (avoid or []) for r in AVOID_MAP.get(a, [])]
    seen, routes = set(), []
    for cand in CANDIDATE_RESTRICTIONS:
        r = sea_route(origin, destination, list(cand) + base_restr)
        if not r:
            continue
        key = (round(r["distance_nm"] / 50), r["passages"])
        if key in seen:
            continue
        seen.add(key)
        if "panama" in r["passages"] and vessel_type == "container" and teu_capacity > NEOPANAMAX_MAX_TEU:
            continue  # too large for the Neopanamax locks
        econ = voyage_economics(r["distance_nm"], r["passages"], vessel_type, teu_capacity, speed_kn)
        routes.append({
            "name": route_name(r["passages"]),
            "via": [PASSAGE_LABELS.get(p, p) for p in r["passages"]],
            "passages": list(r["passages"]),
            "path": [list(pt) for pt in r["path"]],
            **econ,
        })
    if not routes:
        raise ValueError("No feasible sea route with the selected restrictions")
    # Disambiguate duplicate names
    names = {}
    for rt in routes:
        names.setdefault(rt["name"], []).append(rt)
    for name, group in names.items():
        if len(group) > 1:
            for i, rt in enumerate(sorted(group, key=lambda x: x["distance_nm"])):
                rt["name"] = f"{name} ({'shortest' if i == 0 else 'alternative ' + str(i)})"
    weights = OBJECTIVE_WEIGHTS.get(objective, OBJECTIVE_WEIGHTS["balanced"])
    mins = {k: max(min(rt[k] for rt in routes), 1e-6) for k in weights}
    for rt in routes:
        rt["score"] = round(sum(w * rt[k] / mins[k] for k, w in weights.items()), 4)
    routes.sort(key=lambda x: x["score"])
    best = routes[0]
    tradeoff = []
    for s in range(11, 24):
        e = voyage_economics(best["distance_nm"], best["passages"], vessel_type, teu_capacity, float(s))
        tradeoff.append({"speed_kn": s, **{k: e[k] for k in ("duration_days", "fuel_t", "co2_t", "total_cost_usd")}})
    return {"recommended": 0, "objective": objective, "routes": routes, "speed_tradeoff": tradeoff}


def multi_stop(ports: list[str], start: str, return_to_start: bool = False):
    from ortools.constraint_solver import pywrapcp, routing_enums_pb2

    ports = list(dict.fromkeys(ports))
    if start not in ports:
        ports.insert(0, start)
    if len(ports) < 2:
        raise ValueError("Select at least two ports")
    n = len(ports)
    dist = [[0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i != j:
                r = sea_route(ports[i], ports[j])
                dist[i][j] = int(r["distance_nm"]) if r else 10**7
    s = ports.index(start)
    if return_to_start:
        manager = pywrapcp.RoutingIndexManager(n, 1, s)
        size = n
    else:  # open tour: add a dummy end node with zero cost from everywhere
        for row in dist:
            row.append(0)
        dist.append([0] * (n + 1))
        manager = pywrapcp.RoutingIndexManager(n + 1, 1, [s], [n])
        size = n + 1
    routing = pywrapcp.RoutingModel(manager)

    def cb(a, b):
        return dist[manager.IndexToNode(a)][manager.IndexToNode(b)]

    transit = routing.RegisterTransitCallback(cb)
    routing.SetArcCostEvaluatorOfAllVehicles(transit)
    params = pywrapcp.DefaultRoutingSearchParameters()
    params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    params.time_limit.FromSeconds(2)
    sol = routing.SolveWithParameters(params)
    if not sol:
        raise ValueError("Solver found no solution")
    order, idx = [], routing.Start(0)
    while not routing.IsEnd(idx):
        node = manager.IndexToNode(idx)
        if node < n:
            order.append(node)
        idx = sol.Value(routing.NextVar(idx))
    if return_to_start:
        order.append(s)
    seq = [ports[i] for i in order]

    def legs_of(sequence):
        legs, total = [], 0.0
        for a, b in zip(sequence, sequence[1:]):
            r = sea_route(a, b)
            legs.append({"from": a, "to": b, "distance_nm": round(r["distance_nm"], 1),
                         "path": [list(p) for p in r["path"]]})
            total += r["distance_nm"]
        return legs, total

    legs, total = legs_of(seq)
    naive = [start] + [p for p in ports if p != start] + ([start] if return_to_start else [])
    _, naive_total = legs_of(naive)
    _ = size
    return {
        "sequence": seq, "legs": legs, "total_distance_nm": round(total, 1),
        "naive_distance_nm": round(naive_total, 1),
        "saving_pct": round(max(0.0, (naive_total - total) / naive_total * 100), 2) if naive_total else 0.0,
    }


def interpolate(path, fraction):
    """Point + heading at `fraction` (0..1) of the way along a polyline (by distance)."""
    if fraction <= 0:
        return path[0][0], path[0][1], _bearing(path[0], path[min(1, len(path) - 1)])
    seg = [haversine_nm(a, b) for a, b in zip(path, path[1:])]
    total = sum(seg) or 1
    target = min(fraction, 1.0) * total
    acc = 0.0
    for i, L in enumerate(seg):
        if acc + L >= target:
            t = (target - acc) / L if L else 0
            a, b = path[i], path[i + 1]
            lon_b = b[1]
            if abs(lon_b - a[1]) > 180:
                lon_b += -360 if lon_b > a[1] else 360
            lon = a[1] + (lon_b - a[1]) * t
            lon = (lon + 540) % 360 - 180
            return a[0] + (b[0] - a[0]) * t, lon, _bearing(a, b)
        acc += L
    return path[-1][0], path[-1][1], _bearing(path[-2], path[-1]) if len(path) > 1 else 0.0


def haversine_nm(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 3440.065 * math.asin(math.sqrt(min(1.0, h)))


def _bearing(a, b):
    lat1, lat2 = math.radians(a[0]), math.radians(b[0])
    dlon = math.radians(b[1] - a[1])
    x = math.sin(dlon) * math.cos(lat2)
    y = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
    return round((math.degrees(math.atan2(x, y)) + 360) % 360, 1)

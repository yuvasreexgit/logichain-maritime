"""Container (equipment) inventory and empty-container repositioning.

Trade imbalance means export-heavy ports (Shanghai, Ningbo, Nhava Sheva ...) consume more
empty boxes than they receive back, while import-heavy ports (Rotterdam, Los Angeles,
Hamburg ...) accumulate surplus empties. This module

* tracks empties on hand per port and equipment type (``20DC``, ``40HC``, ``40RF``), in TEU;
* derives weekly **demand** (empties needed to stuff export cargo) and **supply** (import
  laden boxes that become empty after devanning) from a per-port baseline plus the carrier's
  share of the forecast trade lanes (``services.demand``);
* computes classic inventory-control levels per port/type:
    - safety stock      SS  = z * sigma_net * sqrt(L)       z = 1.65 (95 % cycle service level)
    - reorder point     ROP = SS + max(d - s, 0) * L
    - order-up-to level S   = SS + max(d, max(d - s, 0) * (L + R))   R = 1-week review period
    - surplus level     MAX = S + 2 * d   (status "surplus" only if still above MAX after
                                           4 weeks of net flow, so export ports that were just
                                           replenished are not flagged)
  where d / s are weekly demand / supply, sigma_net = sqrt((cv_d*d)^2 + (cv_s*s)^2) and L is
  the repositioning lead time in weeks;
* solves the **repositioning problem** as a min-cost transportation LP with Google OR-Tools
  (GLOP): surplus ports supply, deficit ports demand, cost per TEU = sea distance x slot cost
  + 2 lifts; a short-term **lease** is a dummy supply node with a per-TEU price, so the solver
  picks leasing whenever it is cheaper than shipping empties in. Surplus left in place pays
  depot storage over the horizon (a "keep" slack arc), so the objective is total network cost.

CO2 factor: 0.06 kg CO2 per TEU-nm (about 32 g per TEU-km), the per-slot average of a large
container ship (e.g. 14k TEU burning ~150 t VLSFO/day at 16 kn, IMO factor 3.114 t CO2/t fuel,
at partial utilisation). Leased boxes are picked up locally and are counted as 0 maritime CO2.
"""
from __future__ import annotations

import math
import random
import threading
import uuid
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import engine
from ..models import ContainerStock, EquipmentMove
from ..reference_data import PORT_INDEX, PORTS
from . import routing

EQUIPMENT_TYPES = ["20DC", "40HC", "40RF"]
EQUIPMENT_LABELS = {"20DC": "20' Dry", "40HC": "40' High Cube", "40RF": "40' Reefer"}
# Share of TEU volume by equipment type (dry split; reefer share is per port below)
DRY_SPLIT = {"20DC": 0.38, "40HC": 0.62}

Z_95 = 1.65
CV_DEMAND = 0.20
CV_SUPPLY = 0.15
REVIEW_WEEKS = 1.0
LANE_SHARE = 0.04                 # our carrier's share of each forecast trade lane
SLOT_COST_PER_TEU_NM = 0.018      # marginal backhaul slot cost for an empty box, USD / TEU-nm
HANDLING_PER_LIFT = 60.0          # terminal lift (load or discharge), USD / TEU
LEASE_COST_PER_TEU = {"20DC": 200.0, "40HC": 260.0, "40RF": 350.0}  # short-term lease incl. on/off-hire
STORAGE_PER_TEU_DAY = {"20DC": 1.5, "40HC": 1.5, "40RF": 2.5}       # depot storage of idle surplus empties
CO2_KG_PER_TEU_NM = 0.06
REPO_SPEED_KN = 16.0
ROUTE_DETOUR = 1.25               # haversine fallback factor when sea routing fails
UNMET_PENALTY = 1e6
STATUS_LOOKAHEAD_W = 4            # surplus must persist over this many weeks of net flow
SHIP_BUFFER = 1.05                # surplus ports never ship below 105 % of safety stock

# Per-port baseline laden flows in TEU/week (exports, imports) for the carrier's network,
# before adding the trade-lane share. Reflects each port's trade role.
PORT_PROFILE = {
    "CNSHA": (900, 1000), "CNNGB": (1700, 800), "HKHKG": (850, 600), "KRPUS": (750, 700),
    "JPTYO": (600, 900), "SGSIN": (1300, 1450), "INNSA": (700, 600), "INMUN": (780, 520),
    "INMAA": (480, 370), "LKCMB": (460, 480), "AEJEA": (650, 950), "EGPSD": (380, 420),
    "NLRTM": (1100, 1900), "DEHAM": (800, 1350), "BEANR": (820, 1250), "ESALG": (430, 470),
    "GBFXT": (480, 880), "USNYC": (600, 1150), "USLAX": (650, 1900), "BRSSZ": (620, 380),
    "ZADUR": (400, 380),
}
# Reefer share of (exports, imports): produce/meat exporters vs food importers
REEFER_SHARE = {
    "BRSSZ": (0.24, 0.05), "ZADUR": (0.20, 0.06), "INNSA": (0.10, 0.04), "INMUN": (0.08, 0.04),
    "NLRTM": (0.06, 0.14), "DEHAM": (0.05, 0.12), "GBFXT": (0.05, 0.12), "USNYC": (0.05, 0.12),
    "AEJEA": (0.03, 0.15), "JPTYO": (0.03, 0.16), "CNSHA": (0.04, 0.12), "HKHKG": (0.04, 0.10),
}
DEFAULT_REEFER = (0.06, 0.07)
# Repositioning lead time in weeks (feeder / mainline frequency and transit)
LEAD_TIME_W = {
    "CNSHA": 1.0, "CNNGB": 1.0, "HKHKG": 1.0, "KRPUS": 1.0, "SGSIN": 1.0, "JPTYO": 1.5,
    "INNSA": 1.5, "INMUN": 1.5, "INMAA": 1.5, "LKCMB": 1.5, "AEJEA": 1.5, "EGPSD": 1.5,
    "NLRTM": 2.0, "DEHAM": 2.0, "BEANR": 2.0, "ESALG": 2.0, "GBFXT": 2.0,
    "USNYC": 2.0, "USLAX": 2.0, "BRSSZ": 2.5, "ZADUR": 2.5,
}

_lock = threading.Lock()
_flow_cache: dict = {}
_dist_cache: dict = {}
_warm_started = False


def _warm_distances():
    codes = [p[0] for p in PORTS]
    for i, a in enumerate(codes):
        for b in codes[i + 1:]:
            distance_nm(a, b)


def _now():
    return datetime.now(timezone.utc)


def _iso(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


# --------------------------------------------------------------------------- flows
def _lane_volumes() -> dict:
    """Recent average weekly TEU per forecast lane (mean of last 8 weeks of history)."""
    from ml.synth import LANES, lane_series
    out = {}
    for o, d, base, growth in LANES:
        hist = lane_series(o, d, base, growth)
        out[(o, d)] = sum(h["teu"] for h in hist[-8:]) / 8
    return out


def port_flows() -> dict:
    """{port: {type: (demand_teu_wk, supply_teu_wk)}} — cached per day."""
    key = date.today().isoformat()
    with _lock:
        if key in _flow_cache:
            return _flow_cache[key]
    lanes = _lane_volumes()
    flows = {}
    for code, *_ in PORTS:
        exp, imp = PORT_PROFILE.get(code, (500, 500))
        for (o, d), v in lanes.items():
            if o == code:
                exp += LANE_SHARE * v
            if d == code:
                imp += LANE_SHARE * v
        rx, ri = REEFER_SHARE.get(code, DEFAULT_REEFER)
        per = {"40RF": (exp * rx, imp * ri)}
        for t, share in DRY_SPLIT.items():
            per[t] = (exp * (1 - rx) * share, imp * (1 - ri) * share)
        flows[code] = per
    with _lock:
        _flow_cache.clear()
        _flow_cache[key] = flows
    return flows


def lanes_for_port(code: str) -> list[str]:
    from ml.synth import LANES
    return [f"{o}-{d}" for o, d, *_ in LANES if o == code]


def levels(code: str, etype: str, on_hand: int, flows: dict | None = None) -> dict:
    flows = flows or port_flows()
    d, s = flows[code][etype]
    L = LEAD_TIME_W.get(code, 2.0)
    sigma = math.sqrt((CV_DEMAND * d) ** 2 + (CV_SUPPLY * s) ** 2)
    ss = Z_95 * sigma * math.sqrt(L)
    deficit = max(d - s, 0.0)
    rop = ss + deficit * L
    target = ss + max(d, deficit * (L + REVIEW_WEEKS))
    max_level = target + 2 * d
    net = s - d
    if on_hand < ss:
        status = "shortage"
    elif on_hand < rop:
        status = "low"
    elif on_hand > max_level and on_hand + net * STATUS_LOOKAHEAD_W > max_level:
        status = "surplus"   # above max now and still above it after the look-ahead window
    else:
        status = "healthy"
    return {
        "on_hand": int(on_hand),
        "weekly_demand": round(d), "weekly_supply": round(s), "net_weekly": round(net),
        "lead_time_weeks": L, "sigma_weekly": round(sigma),
        "safety_stock": round(ss), "reorder_point": round(rop), "target_level": round(target),
        "max_level": round(max_level),
        "days_of_cover": round(on_hand / (d / 7), 1) if d > 0 else None,
        "status": status,
    }


# --------------------------------------------------------------------------- persistence
def ensure_seeded(db: Session) -> None:
    """Create the inventory tables if missing and seed stock deterministically when empty."""
    ContainerStock.__table__.create(engine, checkfirst=True)
    EquipmentMove.__table__.create(engine, checkfirst=True)
    global _warm_started
    if not _warm_started:
        _warm_started = True
        threading.Thread(target=_warm_distances, daemon=True).start()
    if db.scalar(select(ContainerStock.id).limit(1)) is not None:
        return
    rng = random.Random(2026)
    flows = port_flows()
    for code, *_ in PORTS:
        for t in EQUIPMENT_TYPES:
            lv = levels(code, t, 0, flows)
            d, s = flows[code][t]
            ratio = (s - d) / max(d, 1)
            if ratio < -0.25:          # strongly export-heavy -> running short
                f = rng.uniform(0.15, 0.70)
            elif ratio > 0.35:         # strongly import-heavy -> piling up
                f = rng.uniform(1.9, 3.0)
            else:
                f = rng.uniform(0.8, 1.6)
            on_hand = int(round(lv["target_level"] * f / 5) * 5)
            db.add(ContainerStock(port_code=code, equipment_type=t, on_hand=max(on_hand, 20), updated_at=_now()))
    db.commit()


def _stock_map(db: Session) -> dict:
    ensure_seeded(db)
    rows = db.scalars(select(ContainerStock)).all()
    return {(r.port_code, r.equipment_type): r for r in rows}


# --------------------------------------------------------------------------- summary / detail
STATUS_ORDER = {"shortage": 0, "low": 1, "healthy": 2, "surplus": 3}


def _port_meta(code):
    p = PORT_INDEX[code]
    return {"port_code": code, "name": p[1], "country": p[2], "lat": p[3], "lon": p[4]}


def summary(db: Session, equipment_type: str | None = None) -> dict:
    if equipment_type and equipment_type not in EQUIPMENT_TYPES:
        raise ValueError(f"Unknown equipment_type '{equipment_type}' (use {', '.join(EQUIPMENT_TYPES)})")
    stock = _stock_map(db)
    flows = port_flows()
    types = [equipment_type] if equipment_type else EQUIPMENT_TYPES
    rows = []
    for code, *_ in PORTS:
        by_type = {t: levels(code, t, stock[(code, t)].on_hand, flows) for t in EQUIPMENT_TYPES}
        sel = [by_type[t] for t in types]
        agg = {k: sum(x[k] for x in sel) for k in
               ("on_hand", "weekly_demand", "weekly_supply", "net_weekly", "safety_stock",
                "reorder_point", "target_level", "max_level")}
        if len(sel) == 1:
            status = sel[0]["status"]
            cover = sel[0]["days_of_cover"]
        else:
            # aggregate status: worst shortage/low wins, else surplus if all types are in surplus-ish
            worst = min(sel, key=lambda x: STATUS_ORDER[x["status"]])["status"]
            if worst in ("shortage", "low"):
                status = worst
            elif agg["on_hand"] > agg["max_level"]:
                status = "surplus"
            else:
                status = "healthy"
            cover = round(agg["on_hand"] / (agg["weekly_demand"] / 7), 1) if agg["weekly_demand"] else None
        updated = max(stock[(code, t)].updated_at for t in types)
        rows.append({
            **_port_meta(code), **agg, "days_of_cover": cover, "status": status,
            "role": "export-heavy" if agg["net_weekly"] < -0.15 * agg["weekly_demand"]
            else "import-heavy" if agg["net_weekly"] > 0.15 * agg["weekly_demand"] else "balanced",
            "by_type": {t: {k: by_type[t][k] for k in ("on_hand", "safety_stock", "status", "days_of_cover")}
                        for t in EQUIPMENT_TYPES},
            "updated_at": _iso(updated),
        })
    counts = {s: sum(1 for r in rows if r["status"] == s) for s in STATUS_ORDER}
    kpis = {
        "total_empties_teu": sum(r["on_hand"] for r in rows),
        "ports_total": len(rows),
        "ports_shortage": counts["shortage"],
        "ports_low": counts["low"],
        "ports_healthy": counts["healthy"],
        "ports_surplus": counts["surplus"],
        "weekly_deficit_teu": sum(max(-r["net_weekly"], 0) for r in rows),   # structural export imbalance
        "weekly_surplus_teu": sum(max(r["net_weekly"], 0) for r in rows),
        "stock_below_target_teu": sum(max(r["target_level"] - r["on_hand"], 0) for r in rows),
        "stock_above_max_teu": sum(max(r["on_hand"] - r["max_level"], 0) for r in rows),
    }
    rows.sort(key=lambda r: (STATUS_ORDER[r["status"]], r["days_of_cover"] or 0))
    return {
        "equipment_type": equipment_type, "equipment_types": EQUIPMENT_TYPES, "labels": EQUIPMENT_LABELS,
        "unit": "TEU", "service_level": 0.95, "z": Z_95, "kpis": kpis, "ports": rows,
    }


def _lane_growth(code: str, weeks: int) -> list[float] | None:
    """Week-by-week multipliers from the XGBoost lane forecast (only if already cached/fast)."""
    from . import demand
    lanes = lanes_for_port(code)
    if not lanes:
        return None
    try:
        tot = [0.0] * weeks
        recent = 0.0
        key_day = date.today().isoformat()
        if not all((ln, 12, key_day) in demand._cache for ln in lanes):
            # XGBoost forecasts not warm yet: compute them in the background, use flat demand now
            threading.Thread(target=lambda: [demand.forecast(ln, 12) for ln in lanes], daemon=True).start()
            return None
        for ln in lanes:
            fc = demand.forecast(ln, 12)
            hist = fc["history"]
            recent += sum(h["teu"] for h in hist[-8:]) / 8
            for i in range(weeks):
                tot[i] += fc["forecast"][i]["teu"]
        return [t / recent for t in tot] if recent else None
    except Exception:
        return None


def detail(db: Session, code: str, weeks: int = 12) -> dict:
    code = code.upper()
    if code not in PORT_INDEX:
        raise KeyError(code)
    stock = _stock_map(db)
    flows = port_flows()
    growth = _lane_growth(code, weeks)
    monday = date.today() - timedelta(days=date.today().weekday())
    types = {}
    for t in EQUIPMENT_TYPES:
        lv = levels(code, t, stock[(code, t)].on_hand, flows)
        d, s = flows[code][t]
        # lane share of export demand that follows the forecast; rest is flat baseline
        base_exp = PORT_PROFILE.get(code, (500, 500))[0]
        rx = REEFER_SHARE.get(code, DEFAULT_REEFER)[0]
        base_d = base_exp * (rx if t == "40RF" else (1 - rx) * DRY_SPLIT[t])
        lane_d = max(d - base_d, 0.0)
        series, pos, wk_out = [], float(lv["on_hand"]), None
        series.append({"week": monday.isoformat(), "projected": round(pos), "safety_stock": lv["safety_stock"],
                       "reorder_point": lv["reorder_point"], "target_level": lv["target_level"],
                       "demand": None, "supply": None})
        for i in range(weeks):
            g = growth[i] if growth else 1.0
            dw = base_d + lane_d * g
            pos += s - dw
            wk = monday + timedelta(weeks=i + 1)
            if wk_out is None and pos < lv["safety_stock"]:
                wk_out = wk.isoformat()
            series.append({"week": wk.isoformat(), "projected": round(pos), "safety_stock": lv["safety_stock"],
                           "reorder_point": lv["reorder_point"], "target_level": lv["target_level"],
                           "demand": round(dw), "supply": round(s)})
        types[t] = {**lv, "label": EQUIPMENT_LABELS[t], "projection": series, "breaches_safety_week": wk_out,
                    "lease_cost_per_teu": LEASE_COST_PER_TEU[t]}
    moves = db.scalars(select(EquipmentMove).where(
        (EquipmentMove.to_port == code) | (EquipmentMove.from_port == code)
    ).order_by(EquipmentMove.id.desc()).limit(20)).all()
    return {**_port_meta(code), "lanes": lanes_for_port(code), "forecast_driven": bool(growth),
            "types": types, "recent_moves": [move_out(m) for m in moves]}


# --------------------------------------------------------------------------- optimizer
def distance_nm(a: str, b: str) -> tuple[float, bool]:
    """Sea distance (nm) between two ports, cached; falls back to haversine x 1.25."""
    key = (a, b) if a < b else (b, a)
    if key in _dist_cache:
        return _dist_cache[key]
    try:
        r = routing.sea_route(a, b)
        if not r:
            raise ValueError("no route")
        val = (float(r["distance_nm"]), True)
    except Exception:
        pa, pb = PORT_INDEX[a], PORT_INDEX[b]
        val = (routing.haversine_nm((pa[3], pa[4]), (pb[3], pb[4])) * ROUTE_DETOUR, False)
    _dist_cache[key] = val
    return val


def ship_cost_per_teu(dist: float) -> float:
    return dist * SLOT_COST_PER_TEU_NM + 2 * HANDLING_PER_LIFT


def _nodes(db: Session, etype: str, horizon: int):
    stock = _stock_map(db)
    flows = port_flows()
    supply, demand_ = {}, {}
    info = {}
    for code, *_ in PORTS:
        lv = levels(code, etype, stock[(code, etype)].on_hand, flows)
        projected = lv["on_hand"] + lv["net_weekly"] * horizon
        info[code] = {**lv, "projected": round(projected)}
        # deficit at the horizon, or a safety-stock breach right now (whichever is larger)
        need = max(lv["target_level"] - projected, lv["safety_stock"] - lv["on_hand"])
        if need >= 1:
            demand_[code] = int(round(need))
        else:
            # ship only what is physically there now, never below safety stock
            avail = min(projected - lv["target_level"], lv["on_hand"] - math.ceil(SHIP_BUFFER * lv["safety_stock"]))
            if avail >= 1:
                supply[code] = int(avail)
    return supply, demand_, info


def _move(frm, to, qty, etype):
    if frm == "LEASE":
        return {"from": "LEASE", "from_name": "Short-term lease", "to": to, "to_name": PORT_INDEX[to][1],
                "qty_teu": qty, "distance_nm": 0.0, "cost_per_teu": LEASE_COST_PER_TEU[etype],
                "cost_usd": round(qty * LEASE_COST_PER_TEU[etype]), "co2_t": 0.0, "transit_days": 0.0,
                "mode": "lease", "path": None}
    dist, _ = distance_nm(frm, to)
    cpt = ship_cost_per_teu(dist)
    r = None
    try:
        r = routing.sea_route(frm, to)
    except Exception:
        r = None
    pa, pb = PORT_INDEX[frm], PORT_INDEX[to]
    path = [list(p) for p in r["path"]] if r else [[pa[3], pa[4]], [pb[3], pb[4]]]
    return {"from": frm, "from_name": pa[1], "to": to, "to_name": pb[1], "qty_teu": qty,
            "distance_nm": round(dist, 1), "cost_per_teu": round(cpt, 2), "cost_usd": round(qty * cpt),
            "co2_t": round(qty * dist * CO2_KG_PER_TEU_NM / 1000, 2),
            "transit_days": round(dist / (REPO_SPEED_KN * 24), 1), "mode": "ship", "path": path}


def _totals(moves, supply, store_cost):
    """Network cost = shipping empties + leasing + depot storage of surplus left idle over the horizon."""
    out = {}
    for m in moves:
        if m["mode"] == "ship":
            out[m["from"]] = out.get(m["from"], 0) + m["qty_teu"]
    idle = sum(max(v - out.get(k, 0), 0) for k, v in supply.items())
    ship = sum(m["cost_usd"] for m in moves if m["mode"] == "ship")
    lease = sum(m["cost_usd"] for m in moves if m["mode"] == "lease")
    return {"total_cost_usd": round(ship + lease + idle * store_cost),
            "shipping_cost_usd": round(ship), "leasing_cost_usd": round(lease),
            "storage_cost_usd": round(idle * store_cost), "teu_idle": idle,
            "total_co2_t": round(sum(m["co2_t"] for m in moves), 2),
            "teu_shipped": sum(m["qty_teu"] for m in moves if m["mode"] == "ship"),
            "teu_leased": sum(m["qty_teu"] for m in moves if m["mode"] == "lease"),
            "teu_nm": round(sum(m["qty_teu"] * m["distance_nm"] for m in moves))}


def _baseline(supply, demand_, etype, allow_leasing):
    """Naive greedy rule of thumb: worst deficit first, fill from the nearest surplus port;
    lease only when no surplus is left anywhere."""
    sup = dict(supply)
    moves, unmet = [], 0
    for j in sorted(demand_, key=lambda c: -demand_[c]):
        need = demand_[j]
        for i in sorted(sup, key=lambda c: distance_nm(c, j)[0]):
            if need <= 0:
                break
            q = min(sup[i], need)
            if q > 0:
                moves.append(_move(i, j, q, etype))
                sup[i] -= q
                need -= q
        if need > 0:
            if allow_leasing:
                moves.append(_move("LEASE", j, need, etype))
            else:
                unmet += need
    return moves, unmet


def optimize(db: Session, equipment_type: str = "40HC", horizon_weeks: int = 4, allow_leasing: bool = True) -> dict:
    from ortools.linear_solver import pywraplp

    if equipment_type not in EQUIPMENT_TYPES:
        raise ValueError(f"Unknown equipment_type '{equipment_type}' (use {', '.join(EQUIPMENT_TYPES)})")
    horizon = max(1, min(int(horizon_weeks), 12))
    supply, demand_, info = _nodes(db, equipment_type, horizon)
    S, D = sorted(supply), sorted(demand_)
    lease_cost = LEASE_COST_PER_TEU[equipment_type]

    solver = pywraplp.Solver.CreateSolver("GLOP")
    x, cost = {}, {}
    for i in S:
        for j in D:
            c = ship_cost_per_teu(distance_nm(i, j)[0])
            cost[i, j] = c
            x[i, j] = solver.NumVar(0, supply[i], f"x_{i}_{j}")
    lease = {j: solver.NumVar(0, demand_[j] if allow_leasing else 0, f"lease_{j}") for j in D}
    unmet = {j: solver.NumVar(0, demand_[j], f"unmet_{j}") for j in D}
    keep = {i: solver.NumVar(0, supply[i], f"keep_{i}") for i in S}  # surplus left idle in the depot
    store_cost = STORAGE_PER_TEU_DAY[equipment_type] * 7 * horizon
    for i in S:
        solver.Add(sum(x[i, j] for j in D) + keep[i] == supply[i])
    for j in D:
        solver.Add(sum(x[i, j] for i in S) + lease[j] + unmet[j] == demand_[j])
    obj = solver.Objective()
    for k, v in x.items():
        obj.SetCoefficient(v, cost[k])
    for j in D:
        obj.SetCoefficient(lease[j], lease_cost)
        obj.SetCoefficient(unmet[j], UNMET_PENALTY)
    for i in S:
        obj.SetCoefficient(keep[i], store_cost)
    obj.SetMinimization()
    status = solver.Solve() if D else pywraplp.Solver.OPTIMAL
    if status != pywraplp.Solver.OPTIMAL:
        raise ValueError("Repositioning LP did not reach an optimal solution")

    moves, unmet_total = [], 0
    for (i, j), v in x.items():
        q = int(round(v.solution_value()))
        if q > 0:
            moves.append(_move(i, j, q, equipment_type))
    for j in D:
        q = int(round(lease[j].solution_value()))
        if q > 0:
            moves.append(_move("LEASE", j, q, equipment_type))
        unmet_total += int(round(unmet[j].solution_value()))
    moves.sort(key=lambda m: (m["mode"] != "ship", -m["qty_teu"]))

    base_moves, base_unmet = _baseline(supply, demand_, equipment_type, allow_leasing)
    opt = _totals(moves, supply, store_cost)
    base = _totals(base_moves, supply, store_cost)
    all_lease_cost = sum(demand_.values()) * lease_cost + sum(supply.values()) * store_cost
    saving = base["total_cost_usd"] - opt["total_cost_usd"]
    # Unmet demand makes costs incomparable; report savings on equal service only
    comparable = unmet_total == base_unmet

    shipped_from = {}
    received = {}
    for m in moves:
        if m["mode"] == "ship":
            shipped_from[m["from"]] = shipped_from.get(m["from"], 0) + m["qty_teu"]
        received[m["to"]] = received.get(m["to"], 0) + m["qty_teu"]
    nodes = []
    for code in S + D:
        lv = info[code]
        nodes.append({**_port_meta(code), "role": "supply" if code in supply else "demand",
                      "available_teu": supply.get(code, 0), "required_teu": demand_.get(code, 0),
                      "shipped_out_teu": shipped_from.get(code, 0), "received_teu": received.get(code, 0),
                      "on_hand": lv["on_hand"], "projected_teu": lv["projected"],
                      "target_level": lv["target_level"], "safety_stock": lv["safety_stock"],
                      "status": lv["status"]})
    return {
        "equipment_type": equipment_type, "horizon_weeks": horizon, "allow_leasing": allow_leasing,
        "solver": "OR-Tools GLOP (min-cost transportation LP)",
        "solver_status": "optimal",
        "total_supply_teu": sum(supply.values()), "total_demand_teu": sum(demand_.values()),
        "unmet_teu": unmet_total,
        "moves": moves, **opt,
        "baseline": {"method": "Greedy nearest-surplus (worst deficit first), lease only when no surplus left",
                     "moves": len(base_moves), **base, "unmet_teu": base_unmet},
        "all_leasing_cost_usd": round(all_lease_cost) if allow_leasing else None,
        "savings_usd": round(saving) if comparable else None,
        "savings_pct": round(saving / base["total_cost_usd"] * 100, 2)
        if comparable and base["total_cost_usd"] else None,
        "co2_savings_t": round(base["total_co2_t"] - opt["total_co2_t"], 2),
        "nodes": nodes,
        "assumptions": {
            "slot_cost_usd_per_teu_nm": SLOT_COST_PER_TEU_NM, "handling_usd_per_lift": HANDLING_PER_LIFT,
            "lifts_per_move": 2, "lease_cost_usd_per_teu": lease_cost,
            "storage_usd_per_teu_day": STORAGE_PER_TEU_DAY[equipment_type],
            "storage_cost_usd_per_idle_teu": round(store_cost, 2),
            "co2_kg_per_teu_nm": CO2_KG_PER_TEU_NM, "repositioning_speed_kn": REPO_SPEED_KN,
            "service_level": 0.95, "z": Z_95,
        },
    }


def execute(db: Session, user: str, equipment_type: str = "40HC", horizon_weeks: int = 4,
            allow_leasing: bool = True) -> dict:
    """Recompute the plan against current stock (so it can't be stale or forged) and apply it."""
    plan = optimize(db, equipment_type, horizon_weeks, allow_leasing)
    stock = _stock_map(db)
    plan_id = "REPO-" + _now().strftime("%Y%m%d") + "-" + uuid.uuid4().hex[:6].upper()
    now = _now()
    before = {k[0]: v.on_hand for k, v in stock.items() if k[1] == equipment_type}
    for m in plan["moves"]:
        q = m["qty_teu"]
        if m["from"] != "LEASE":
            src = stock[(m["from"], equipment_type)]
            q = min(q, src.on_hand)
            src.on_hand -= q
            src.updated_at = now
        dst = stock[(m["to"], equipment_type)]
        dst.on_hand += q
        dst.updated_at = now
        frac = q / m["qty_teu"] if m["qty_teu"] else 0
        db.add(EquipmentMove(plan_id=plan_id, from_port=m["from"], to_port=m["to"], equipment_type=equipment_type,
                             qty=q, distance_nm=m["distance_nm"], cost_usd=m["cost_usd"] * frac,
                             co2_t=round(m["co2_t"] * frac, 2),
                             status="executed", created_by=user, created_at=now))
    db.commit()
    changes = [{"port_code": c, "before": before[c], "after": stock[(c, equipment_type)].on_hand}
               for c in before if before[c] != stock[(c, equipment_type)].on_hand]
    return {"plan_id": plan_id, "executed_moves": len(plan["moves"]), "equipment_type": equipment_type,
            "total_cost_usd": plan["total_cost_usd"], "total_co2_t": plan["total_co2_t"],
            "teu_shipped": plan["teu_shipped"], "teu_leased": plan["teu_leased"],
            "savings_pct": plan["savings_pct"], "stock_changes": changes, "executed_by": user,
            "executed_at": _iso(now)}


def move_out(m: EquipmentMove) -> dict:
    return {"id": m.id, "plan_id": m.plan_id, "from": m.from_port,
            "from_name": "Short-term lease" if m.from_port == "LEASE" else PORT_INDEX.get(m.from_port, (0, m.from_port))[1],
            "to": m.to_port, "to_name": PORT_INDEX.get(m.to_port, (0, m.to_port))[1],
            "equipment_type": m.equipment_type, "qty_teu": m.qty, "distance_nm": m.distance_nm,
            "cost_usd": round(m.cost_usd), "co2_t": m.co2_t, "status": m.status,
            "created_by": m.created_by, "created_at": _iso(m.created_at)}


def recent_moves(db: Session, limit: int = 50) -> list[dict]:
    ensure_seeded(db)
    rows = db.scalars(select(EquipmentMove).where(EquipmentMove.status == "executed")
                      .order_by(EquipmentMove.id.desc()).limit(limit)).all()
    return [move_out(m) for m in rows]


# --------------------------------------------------------------------------- REAL empty-container flows
def real_empty_flows(months: int = 36) -> dict:
    """Real monthly empty-container flows at the San Pedro Bay ports (public port statistics, see
    ml/port_stats.py). Shows the real-world imbalance this module optimises: boxes arrive FULL from Asia
    (loaded imports) but most leave EMPTY (empty exports), because US exports are much smaller."""
    from ml.port_stats import PORT_NAMES, SOURCES, load

    df = load()
    out = []
    for port, g in df.groupby("port"):
        g = g.sort_values(["year", "month"])
        last12 = g.tail(12)
        li, le = float(last12.loaded_imports.sum()), float(last12.loaded_exports.sum())
        ee, ei = float(last12.empty_exports.sum()), float(last12.empty_imports.sum())
        out.append({
            "port": port, "name": PORT_NAMES[port], "source": SOURCES[port],
            "last_month": g.month_start.iloc[-1],
            "last12": {
                "loaded_imports_teu": round(li), "loaded_exports_teu": round(le),
                "empty_exports_teu": round(ee), "empty_imports_teu": round(ei),
                "empty_share_of_exports": round(ee / (ee + le), 4) if ee + le else None,
                "imbalance_teu": round(li - le),
            },
            "monthly": [{"month": r.month_start, "loaded_imports": round(r.loaded_imports),
                         "loaded_exports": round(r.loaded_exports), "empty_exports": round(r.empty_exports),
                         "empty_imports": round(r.empty_imports)} for r in g.tail(months).itertuples()],
        })
    return {"kind": "real", "ports": out}

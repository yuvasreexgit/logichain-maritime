"""Container equipment inventory and empty-container repositioning (OR-Tools LP).

Ordering matters: `/inventory/reposition/execute` mutates the shared stock table, so all
read-only checks come first and the execute tests sit at the bottom of this module. The execute
tests use 40RF (carrier) and 20DC (admin) only after every read-only test has run.
"""
import math
import re

import pytest

TYPES = ("20DC", "40HC", "40RF")
STATUSES = {"shortage", "low", "healthy", "surplus"}
PLAN_ID_RE = re.compile(r"^REPO-\d{8}-[0-9A-F]{6}$")


def _plan(client, headers, **body):
    r = client.post("/api/inventory/reposition", json=body, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _stock(client, headers, etype):
    rows = client.get(f"/api/inventory?equipment_type={etype}", headers=headers).json()["ports"]
    return {r["port_code"]: r["on_hand"] for r in rows}


@pytest.fixture(scope="module")
def plan_40hc(client, tokens):
    return _plan(client, tokens["port"], equipment_type="40HC", horizon_weeks=4, allow_leasing=True)


# --------------------------------------------------------------------------- auth
@pytest.mark.parametrize("method,path,body", [
    ("get", "/api/inventory", None),
    ("get", "/api/inventory?equipment_type=40HC", None),
    ("get", "/api/inventory/CNSHA", None),
    ("get", "/api/inventory/moves", None),
    ("post", "/api/inventory/reposition", {"equipment_type": "40HC"}),
    ("post", "/api/inventory/reposition/execute", {"equipment_type": "40HC"}),
])
def test_inventory_requires_auth(client, method, path, body):
    r = client.get(path) if method == "get" else client.post(path, json=body)
    assert r.status_code == 401


# --------------------------------------------------------------------------- summary
def test_summary_shape(client, shipper_headers):
    r = client.get("/api/inventory", headers=shipper_headers)
    assert r.status_code == 200
    d = r.json()
    assert d["equipment_type"] is None
    assert d["equipment_types"] == list(TYPES)
    assert d["unit"] == "TEU" and d["service_level"] == 0.95 and d["z"] == 1.65
    assert set(d["labels"]) == set(TYPES)
    ports = d["ports"]
    assert len(ports) == 21
    for p in ports:
        for k in ("port_code", "name", "country", "lat", "lon", "on_hand", "weekly_demand", "weekly_supply",
                  "net_weekly", "safety_stock", "reorder_point", "target_level", "max_level", "days_of_cover",
                  "status", "role", "by_type", "updated_at"):
            assert k in p, k
        assert p["status"] in STATUSES
        assert p["role"] in {"export-heavy", "import-heavy", "balanced"}
        assert set(p["by_type"]) == set(TYPES)
        assert p["on_hand"] == sum(p["by_type"][t]["on_hand"] for t in TYPES)
        assert p["on_hand"] >= 0
        assert p["safety_stock"] <= p["reorder_point"] <= p["target_level"] + 1 <= p["max_level"] + 1
    k = d["kpis"]
    assert k["ports_total"] == 21
    assert k["total_empties_teu"] == sum(p["on_hand"] for p in ports)
    assert k["ports_shortage"] + k["ports_low"] + k["ports_healthy"] + k["ports_surplus"] == 21
    # most critical first
    order = {"shortage": 0, "low": 1, "healthy": 2, "surplus": 3}
    ranks = [order[p["status"]] for p in ports]
    assert ranks == sorted(ranks)


def test_trade_imbalance_roles(client, shipper_headers):
    """Export hubs run short of empties, import hubs accumulate them."""
    ports = {p["port_code"]: p for p in client.get("/api/inventory", headers=shipper_headers).json()["ports"]}
    assert ports["CNNGB"]["role"] == "export-heavy" and ports["CNNGB"]["net_weekly"] < 0
    assert ports["USLAX"]["role"] == "import-heavy" and ports["USLAX"]["net_weekly"] > 0
    assert ports["NLRTM"]["role"] == "import-heavy"


@pytest.mark.parametrize("etype", TYPES)
def test_summary_per_type_filter(client, shipper_headers, etype):
    all_rows = {p["port_code"]: p for p in client.get("/api/inventory", headers=shipper_headers).json()["ports"]}
    d = client.get(f"/api/inventory?equipment_type={etype}", headers=shipper_headers).json()
    assert d["equipment_type"] == etype
    assert len(d["ports"]) == 21
    for p in d["ports"]:
        bt = all_rows[p["port_code"]]["by_type"][etype]
        assert p["on_hand"] == bt["on_hand"]
        assert p["status"] == bt["status"]
        assert p["safety_stock"] == bt["safety_stock"]
    assert d["kpis"]["total_empties_teu"] == sum(all_rows[c]["by_type"][etype]["on_hand"] for c in all_rows)


@pytest.mark.parametrize("bad", ["45HC", "40hc", "x"])
def test_summary_bad_type_422(client, shipper_headers, bad):
    assert client.get(f"/api/inventory?equipment_type={bad}", headers=shipper_headers).status_code == 422


# --------------------------------------------------------------------------- port detail
def test_port_detail(client, shipper_headers):
    r = client.get("/api/inventory/CNSHA", headers=shipper_headers)
    assert r.status_code == 200
    d = r.json()
    assert d["port_code"] == "CNSHA" and d["name"] == "Shanghai"
    assert "CNSHA-NLRTM" in d["lanes"] and all(ln.startswith("CNSHA-") for ln in d["lanes"])
    assert isinstance(d["forecast_driven"], bool)
    assert isinstance(d["recent_moves"], list)
    assert set(d["types"]) == set(TYPES)
    for t, v in d["types"].items():
        assert v["status"] in STATUSES
        assert v["lease_cost_per_teu"] > 0
        proj = v["projection"]
        assert len(proj) == 13, "now + 12 weeks"
        assert proj[0]["projected"] == v["on_hand"]
        assert proj[0]["demand"] is None and proj[0]["supply"] is None
        assert all(p["demand"] is not None for p in proj[1:])
        # projection = on hand + cumulative net flow (no repositioning)
        for prev, cur in zip(proj, proj[1:]):
            assert cur["projected"] - prev["projected"] == pytest.approx(cur["supply"] - cur["demand"], abs=2)
        # safety stock formula SS = 1.65 * sqrt((0.2 d)^2 + (0.15 s)^2) * sqrt(L)
        ss = 1.65 * math.hypot(0.2 * v["weekly_demand"], 0.15 * v["weekly_supply"]) * math.sqrt(v["lead_time_weeks"])
        assert v["safety_stock"] == pytest.approx(ss, rel=0.02, abs=2)
        # breach week is the first projected week below safety stock
        below = [p["week"] for p in proj[1:] if p["projected"] < p["safety_stock"]]
        if v["breaches_safety_week"] is not None:
            assert v["breaches_safety_week"] == below[0]


def test_port_detail_case_insensitive_and_404(client, shipper_headers):
    assert client.get("/api/inventory/nlrtm", headers=shipper_headers).json()["port_code"] == "NLRTM"
    assert client.get("/api/inventory/XXXXX", headers=shipper_headers).status_code == 404


# --------------------------------------------------------------------------- reposition plan (read-only)
def test_plan_shape(plan_40hc):
    p = plan_40hc
    assert p["equipment_type"] == "40HC" and p["horizon_weeks"] == 4 and p["allow_leasing"] is True
    assert p["solver_status"] == "optimal"
    for m in p["moves"]:
        assert m["mode"] in {"ship", "lease"}
        assert m["qty_teu"] > 0
        if m["mode"] == "lease":
            assert m["from"] == "LEASE" and m["co2_t"] == 0 and m["path"] is None
        else:
            assert m["distance_nm"] > 0 and len(m["path"]) >= 2
            assert m["co2_t"] == pytest.approx(m["qty_teu"] * m["distance_nm"] * 0.06 / 1000, abs=0.05)
    assert p["teu_shipped"] == sum(m["qty_teu"] for m in p["moves"] if m["mode"] == "ship")
    assert p["teu_leased"] == sum(m["qty_teu"] for m in p["moves"] if m["mode"] == "lease")
    assert p["total_cost_usd"] == pytest.approx(
        p["shipping_cost_usd"] + p["leasing_cost_usd"] + p["storage_cost_usd"], abs=3)
    assert p["assumptions"]["lease_cost_usd_per_teu"] == 260


def test_plan_balances_supply_and_demand(plan_40hc):
    p = plan_40hc
    assert p["unmet_teu"] == 0, "with leasing allowed every deficit must be covered"
    nodes = {n["port_code"]: n for n in p["nodes"]}
    assert p["total_demand_teu"] == sum(n["required_teu"] for n in nodes.values())
    assert p["total_supply_teu"] == sum(n["available_teu"] for n in nodes.values())
    assert p["total_demand_teu"] > 0, "seed data has export ports below target"
    received, shipped = {}, {}
    for m in p["moves"]:
        received[m["to"]] = received.get(m["to"], 0) + m["qty_teu"]
        if m["mode"] == "ship":
            shipped[m["from"]] = shipped.get(m["from"], 0) + m["qty_teu"]
            assert nodes[m["from"]]["role"] == "supply"
        assert nodes[m["to"]]["role"] == "demand"
    for code, n in nodes.items():
        if n["role"] == "demand":
            assert received.get(code, 0) == pytest.approx(n["required_teu"], abs=1), code
            assert n["received_teu"] == received.get(code, 0)
        else:
            assert shipped.get(code, 0) <= n["available_teu"], code
            assert n["shipped_out_teu"] == shipped.get(code, 0)
            assert n["available_teu"] <= n["on_hand"], "never ship more than is physically there"


def test_optimized_cost_not_worse_than_baseline(client, port_headers, plan_40hc):
    for p in (plan_40hc, _plan(client, port_headers, equipment_type="20DC", horizon_weeks=6)):
        b = p["baseline"]
        assert p["total_cost_usd"] <= b["total_cost_usd"] + 1
        if p["savings_usd"] is not None:
            assert p["savings_usd"] == pytest.approx(b["total_cost_usd"] - p["total_cost_usd"], abs=1)
            assert p["savings_usd"] >= -1
        if p["all_leasing_cost_usd"] is not None:
            assert p["total_cost_usd"] <= p["all_leasing_cost_usd"] + 1


def test_leasing_off_reports_unmet(client, port_headers, plan_40hc):
    off = _plan(client, port_headers, equipment_type="40HC", horizon_weeks=4, allow_leasing=False)
    assert off["allow_leasing"] is False
    assert off["teu_leased"] == 0 and off["leasing_cost_usd"] == 0
    assert all(m["mode"] == "ship" for m in off["moves"])
    assert off["all_leasing_cost_usd"] is None
    # same nodes as with leasing on; any shortfall the network can't cover is unmet
    assert off["total_demand_teu"] == plan_40hc["total_demand_teu"]
    expected_unmet = max(off["total_demand_teu"] - off["total_supply_teu"], 0)
    assert off["unmet_teu"] == pytest.approx(expected_unmet, abs=len(off["nodes"]))
    assert off["teu_shipped"] + off["unmet_teu"] == pytest.approx(off["total_demand_teu"], abs=len(off["nodes"]))
    if plan_40hc["teu_leased"] > 0 and off["total_demand_teu"] > off["total_supply_teu"]:
        assert off["unmet_teu"] > 0


def test_longer_horizon_needs_more_empties(client, port_headers):
    short = _plan(client, port_headers, equipment_type="40HC", horizon_weeks=1)
    long = _plan(client, port_headers, equipment_type="40HC", horizon_weeks=8)
    assert long["total_demand_teu"] >= short["total_demand_teu"]


@pytest.mark.parametrize("body", [
    {"equipment_type": "45HC"}, {"horizon_weeks": 0}, {"horizon_weeks": 13}, {"allow_leasing": "maybe"},
])
def test_plan_validation_422(client, port_headers, body):
    assert client.post("/api/inventory/reposition", json=body, headers=port_headers).status_code == 422


def test_plan_does_not_mutate_stock(client, port_headers):
    before = client.get("/api/inventory", headers=port_headers).json()
    moves_before = client.get("/api/inventory/moves", headers=port_headers).json()
    for t in TYPES:
        _plan(client, port_headers, equipment_type=t)
    after = client.get("/api/inventory", headers=port_headers).json()
    assert [(p["port_code"], p["by_type"]) for p in before["ports"]] == \
        [(p["port_code"], p["by_type"]) for p in after["ports"]]
    assert client.get("/api/inventory/moves", headers=port_headers).json() == moves_before


@pytest.mark.parametrize("role", ["shipper", "port", "consignee"])
def test_execute_forbidden_for_other_roles(client, tokens, role):
    before = _stock(client, tokens["admin"], "40RF")
    r = client.post("/api/inventory/reposition/execute", json={"equipment_type": "40RF"}, headers=tokens[role])
    assert r.status_code == 403
    assert _stock(client, tokens["admin"], "40RF") == before


def test_execute_validation_422(client, carrier_headers):
    r = client.post("/api/inventory/reposition/execute", json={"equipment_type": "45HC"}, headers=carrier_headers)
    assert r.status_code == 422


# --------------------------------------------------------------------------- execute (mutating: keep last)
@pytest.fixture(scope="module")
def executed_40rf(client, tokens):
    hdr = tokens["carrier"]
    stock_before = _stock(client, hdr, "40RF")
    plan = _plan(client, hdr, equipment_type="40RF", horizon_weeks=4, allow_leasing=True)
    r = client.post("/api/inventory/reposition/execute",
                    json={"equipment_type": "40RF", "horizon_weeks": 4, "allow_leasing": True}, headers=hdr)
    assert r.status_code == 200, r.text
    return {"plan": plan, "result": r.json(), "before": stock_before, "after": _stock(client, hdr, "40RF")}


def test_carrier_execute_applies_plan(executed_40rf):
    plan, res, before, after = (executed_40rf[k] for k in ("plan", "result", "before", "after"))
    assert PLAN_ID_RE.match(res["plan_id"])
    assert res["equipment_type"] == "40RF" and res["executed_by"] == "carrier"
    assert res["executed_moves"] == len(plan["moves"]) > 0
    assert res["teu_shipped"] == plan["teu_shipped"] and res["teu_leased"] == plan["teu_leased"]
    assert res["executed_at"]
    # stock_changes match the real stock table
    changes = {c["port_code"]: c for c in res["stock_changes"]}
    assert changes, "executing a non-empty plan must change stock"
    for code, c in changes.items():
        assert c["before"] == before[code] and c["after"] == after[code]
    for code in before:
        if code not in changes:
            assert before[code] == after[code]
    # conservation: total stock grows exactly by the leased TEU (shipping only relocates boxes)
    assert sum(after.values()) - sum(before.values()) == res["teu_leased"]
    # per-port: destination +received, source -shipped
    delta = {}
    for m in plan["moves"]:
        delta[m["to"]] = delta.get(m["to"], 0) + m["qty_teu"]
        if m["mode"] == "ship":
            delta[m["from"]] = delta.get(m["from"], 0) - m["qty_teu"]
    for code, dq in delta.items():
        assert after[code] - before[code] == dq, code
    assert all(v >= 0 for v in after.values())


def test_replan_after_execute_moves_nothing(client, carrier_headers, executed_40rf):
    again = _plan(client, carrier_headers, equipment_type="40RF", horizon_weeks=4, allow_leasing=True)
    moved = again["teu_shipped"] + again["teu_leased"]
    assert moved <= max(5, 0.02 * executed_40rf["plan"]["total_demand_teu"]), again["moves"]
    assert again["total_demand_teu"] <= 5


def test_moves_lists_executed_moves(client, carrier_headers, executed_40rf):
    pid = executed_40rf["result"]["plan_id"]
    moves = client.get("/api/inventory/moves", headers=carrier_headers).json()
    mine = [m for m in moves if m["plan_id"] == pid]
    assert len(mine) == executed_40rf["result"]["executed_moves"]
    for m in mine:
        assert m["status"] == "executed" and m["created_by"] == "carrier" and m["equipment_type"] == "40RF"
        assert m["qty_teu"] > 0
        assert set(m) >= {"id", "from", "from_name", "to", "to_name", "distance_nm", "cost_usd", "co2_t",
                          "created_at"}
        if m["from"] == "LEASE":
            assert m["from_name"] == "Short-term lease"
    ids = [m["id"] for m in moves]
    assert ids == sorted(ids, reverse=True), "newest first"
    assert len(client.get("/api/inventory/moves?limit=1", headers=carrier_headers).json()) == 1
    assert client.get("/api/inventory/moves?limit=0", headers=carrier_headers).status_code == 422


def test_port_detail_shows_recent_moves(client, carrier_headers, executed_40rf):
    pid = executed_40rf["result"]["plan_id"]
    dest = next(m["to"] for m in executed_40rf["plan"]["moves"])
    d = client.get(f"/api/inventory/{dest}", headers=carrier_headers).json()
    assert any(m["plan_id"] == pid for m in d["recent_moves"])


def test_admin_can_execute(client, admin_headers, executed_40rf):
    r = client.post("/api/inventory/reposition/execute",
                    json={"equipment_type": "20DC", "horizon_weeks": 4, "allow_leasing": True}, headers=admin_headers)
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["executed_by"] == "admin" and res["equipment_type"] == "20DC"
    assert PLAN_ID_RE.match(res["plan_id"]) and res["plan_id"] != executed_40rf["result"]["plan_id"]

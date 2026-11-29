"""Voyage optimisation: sea-lane routing, cubic fuel law, CO2, objectives and OR-Tools TSP."""
import pytest

from app.config import CO2_PER_T_FUEL
from app.services import routing


@pytest.fixture(scope="module")
def sha_rtm(client):
    r = client.post("/api/routes/optimize", json={"origin": "CNSHA", "destination": "NLRTM", "teu_capacity": 14000})
    assert r.status_code == 200, r.text
    return r.json()


def _by_passage(routes, passage):
    return [rt for rt in routes if passage in rt["passages"]]


def test_optimize_shape(sha_rtm):
    assert sha_rtm["recommended"] == 0
    assert sha_rtm["objective"] == "balanced"
    assert len(sha_rtm["routes"]) >= 2
    for rt in sha_rtm["routes"]:
        for k in ("name", "via", "passages", "path", "distance_nm", "duration_days", "fuel_t", "co2_t",
                  "fuel_cost_usd", "canal_fees_usd", "charter_cost_usd", "war_risk_usd", "total_cost_usd",
                  "risk_score", "score"):
            assert k in rt, k
        assert len(rt["path"]) >= 2 and all(len(pt) == 2 for pt in rt["path"])
        assert 0 <= rt["risk_score"] <= 0.95
    scores = [rt["score"] for rt in sha_rtm["routes"]]
    assert scores == sorted(scores), "routes sorted best-first"
    names = [rt["name"] for rt in sha_rtm["routes"]]
    assert len(names) == len(set(names)), "route names disambiguated"


def test_suez_shorter_than_cape_shanghai_rotterdam(sha_rtm):
    suez, cape = _by_passage(sha_rtm["routes"], "suez"), _by_passage(sha_rtm["routes"], "cape")
    assert suez and cape, [rt["passages"] for rt in sha_rtm["routes"]]
    s, c = min(suez, key=lambda r: r["distance_nm"]), min(cape, key=lambda r: r["distance_nm"])
    assert s["distance_nm"] < c["distance_nm"]
    assert 9000 < s["distance_nm"] < 12000
    assert c["distance_nm"] - s["distance_nm"] > 2000      # the Cape detour is ~3,000+ nm
    assert s["canal_fees_usd"] > 0 and c["canal_fees_usd"] == 0
    assert s["war_risk_usd"] > 0                            # Red Sea / Bab-el-Mandeb premium
    assert s["duration_days"] < c["duration_days"]


def test_speed_tradeoff_is_monotone(sha_rtm):
    t = sha_rtm["speed_tradeoff"]
    assert [x["speed_kn"] for x in t] == list(range(11, 24))
    fuel = [x["fuel_t"] for x in t]
    days = [x["duration_days"] for x in t]
    assert fuel == sorted(fuel), "faster -> more fuel per voyage (cubic law)"
    assert days == sorted(days, reverse=True), "faster -> shorter voyage"


def test_cubic_fuel_law_slow_steaming_saves_fuel():
    slow = routing.voyage_economics(10000, (), "container", 8000, 14.0)
    fast = routing.voyage_economics(10000, (), "container", 8000, 20.0)
    assert slow["fuel_t"] < fast["fuel_t"]
    assert slow["duration_days"] > fast["duration_days"]
    # Per voyage, main-engine fuel scales with v^2 (v^3 per day x 1/v days). Aux fuel scales with 1/v.
    _, f_design, aux, _ = routing._profile("container", 8000)
    v_d = routing.VESSEL_PROFILES["container"][0]

    def expected(v):
        days = 10000 / (v * 24)
        return days * (f_design * (v / v_d) ** 3 + aux)
    assert slow["fuel_t"] == pytest.approx(expected(14.0), rel=1e-3)
    assert fast["fuel_t"] == pytest.approx(expected(20.0), rel=1e-3)


def test_speed_is_clamped():
    lo = routing.voyage_economics(5000, (), "bulker", 0, 2.0)
    assert lo == routing.voyage_economics(5000, (), "bulker", 0, 8.0)


@pytest.mark.parametrize("speed", [12.0, 16.0, 21.0])
def test_co2_is_fuel_times_imo_factor(speed):
    e = routing.voyage_economics(8000, ("suez",), "container", 10000, speed)
    assert CO2_PER_T_FUEL == pytest.approx(3.114)
    assert e["co2_t"] == pytest.approx(e["fuel_t"] * 3.114, abs=0.5)


def test_co2_factor_in_api(sha_rtm):
    for rt in sha_rtm["routes"]:
        assert rt["co2_t"] == pytest.approx(rt["fuel_t"] * 3.114, rel=1e-3)


def test_total_cost_is_sum_of_components(sha_rtm):
    for rt in sha_rtm["routes"]:
        parts = rt["fuel_cost_usd"] + rt["canal_fees_usd"] + rt["charter_cost_usd"] + rt["war_risk_usd"]
        assert rt["total_cost_usd"] == pytest.approx(parts, abs=3)


def test_objectives_change_scores(client):
    res = {}
    for obj in ("balanced", "time", "cost", "co2"):
        r = client.post("/api/routes/optimize", json={"origin": "CNSHA", "destination": "NLRTM", "objective": obj})
        assert r.status_code == 200
        res[obj] = r.json()
        assert res[obj]["objective"] == obj
    signature = {obj: tuple((rt["name"], rt["score"]) for rt in d["routes"]) for obj, d in res.items()}
    assert len(set(signature.values())) > 1, "different objectives must rank/score routes differently"
    # 'time' must recommend the fastest route, 'co2' the lowest-emission one
    t = res["time"]["routes"]
    assert t[0]["duration_days"] == min(rt["duration_days"] for rt in t)
    c = res["co2"]["routes"]
    assert c[0]["co2_t"] == min(rt["co2_t"] for rt in c)


def test_avoid_suez_and_red_sea(client):
    r = client.post("/api/routes/optimize",
                    json={"origin": "CNSHA", "destination": "NLRTM", "avoid": ["suez", "red_sea"]}).json()
    for rt in r["routes"]:
        assert "suez" not in rt["passages"] and "babalmandab" not in rt["passages"]


def test_large_ship_excluded_from_panama(client):
    r = client.post("/api/routes/optimize",
                    json={"origin": "CNSHA", "destination": "USNYC", "teu_capacity": 20000}).json()
    assert all("panama" not in rt["passages"] for rt in r["routes"])


@pytest.mark.parametrize("body,status", [
    ({"origin": "INNSA", "destination": "INNSA"}, 400),
    ({"origin": "INNSA", "destination": "NLRTM", "objective": "fastest"}, 422),
    ({"origin": "INNSA", "destination": "NLRTM", "avoid": ["arctic"]}, 422),
])
def test_optimize_validation(client, body, status):
    assert client.post("/api/routes/optimize", json=body).status_code == status


def test_unknown_port_rejected(client):
    assert client.post("/api/routes/optimize", json={"origin": "XXXXX", "destination": "NLRTM"}).status_code == 400


@pytest.mark.slow
def test_multi_stop_open_tour_is_permutation(client):
    ports = ["CNSHA", "SGSIN", "INNSA", "AEJEA", "NLRTM"]
    r = client.post("/api/routes/multi-stop", json={"ports": ports, "start": "CNSHA", "return_to_start": False})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["sequence"][0] == "CNSHA"
    assert sorted(d["sequence"]) == sorted(ports)
    assert len(d["legs"]) == len(ports) - 1
    assert [leg["from"] for leg in d["legs"]] == d["sequence"][:-1]
    assert [leg["to"] for leg in d["legs"]] == d["sequence"][1:]
    assert d["total_distance_nm"] == pytest.approx(sum(leg["distance_nm"] for leg in d["legs"]), abs=1)
    assert d["total_distance_nm"] <= d["naive_distance_nm"] + 1
    assert 0 <= d["saving_pct"] < 100


@pytest.mark.slow
def test_multi_stop_beats_bad_naive_order(client):
    # Input order zig-zags Europe <-> Asia; the solver must find a much shorter rotation.
    ports = ["NLRTM", "CNSHA", "DEHAM", "SGSIN"]
    d = client.post("/api/routes/multi-stop", json={"ports": ports, "start": "NLRTM"}).json()
    assert sorted(d["sequence"]) == sorted(ports)
    assert d["saving_pct"] > 10


@pytest.mark.slow
def test_multi_stop_round_trip_returns_to_start(client):
    ports = ["SGSIN", "INNSA", "AEJEA"]
    d = client.post("/api/routes/multi-stop", json={"ports": ports, "start": "SGSIN", "return_to_start": True}).json()
    assert d["sequence"][0] == d["sequence"][-1] == "SGSIN"
    assert sorted(d["sequence"][:-1]) == sorted(ports)
    assert len(d["legs"]) == len(ports)


def test_multi_stop_start_added_and_validation(client):
    assert client.post("/api/routes/multi-stop", json={"ports": ["SGSIN"], "start": "SGSIN"}).status_code == 422
    d = client.post("/api/routes/multi-stop", json={"ports": ["SGSIN", "SGSIN"], "start": "SGSIN"})
    assert d.status_code == 400  # duplicates collapse to a single port


def test_route_name_and_category():
    assert routing.route_name(("babalmandab", "suez")) == "Via Suez Canal"
    assert routing.route_name(("cape",)) == "Via Cape of Good Hope"
    assert routing.route_via_category(("horn",)) == "cape"
    assert routing.route_via_category(()) == "direct"


def test_haversine_known_distance():
    # One degree of latitude ~ 60 nautical miles
    assert routing.haversine_nm((0, 0), (1, 0)) == pytest.approx(60.0, rel=0.01)

"""Live data endpoints (Digitraffic AIS + Open-Meteo). The providers are replaced by fakes: tests never touch the network."""
import time

import pytest

from app.services import live_data


def _now_ms(offset_s=0):
    return int((time.time() - offset_s) * 1000)


def _fake_locations():
    def feat(mmsi, lat, lon, sog, heading=90, age=60, nav=0):
        return {"mmsi": mmsi, "type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "properties": {"mmsi": mmsi, "sog": sog, "cog": 45.0, "navStat": nav, "heading": heading,
                               "timestampExternal": _now_ms(age)}}
    return {"type": "FeatureCollection", "dataUpdatedTime": "2026-12-13T10:00:00Z", "features": [
        feat(111, 60.1, 24.9, 14.2),                    # cargo, under way
        feat(222, 59.5, 22.0, 0.0, nav=5),              # tanker, moored
        feat(333, 61.0, 21.0, 11.0, heading=511),       # heading unavailable -> use course
        feat(444, 60.5, 25.5, 113.0),                   # SAR aircraft speed -> dropped
        feat(555, 60.2, 24.0, 9.0, age=3 * 3600),       # stale fix -> dropped
    ]}


def _fake_vessels():
    return {111: {"mmsi": 111, "name": "BALTIC TRADER ", "shipType": 70, "destination": "FIHEL", "imo": 9000001, "draught": 85},
            222: {"mmsi": 222, "name": "NORDIC OIL", "shipType": 80, "destination": "", "imo": 9000002},
            333: {"mmsi": 333, "name": "FERRY ONE", "shipType": 60}}


def _fake_sea(points):
    # waves grow with latitude so a route through the "north" gets rough
    return [{"lat": a, "lon": b, "time": "2026-12-13T10:00", "wave_height_m": None if b > 170 else round(abs(a) / 10, 2),
             "wave_period_s": 6.0, "wave_direction_deg": 270, "swell_height_m": 0.5, "current_kn": 1.0,
             "current_direction_deg": 90, "wind_kn": 15.0, "wind_direction_deg": 250} for a, b in points]


@pytest.fixture(autouse=True)
def fake_providers(monkeypatch):
    live_data.clear_cache()
    monkeypatch.setattr(live_data.config, "LIVE_DATA", True)
    monkeypatch.setattr(live_data, "_fetch_locations", _fake_locations)
    monkeypatch.setattr(live_data, "_fetch_vessels", _fake_vessels)
    monkeypatch.setattr(live_data, "_fetch_sea", _fake_sea)
    yield
    live_data.clear_cache()


def test_live_ships_moving_only(client):
    r = client.get("/api/live/ships")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["live"] is True and d["total_fresh"] == 3          # stale fix and aircraft excluded
    names = [s["name"] for s in d["ships"]]
    assert names == ["BALTIC TRADER", "FERRY ONE"]               # moored tanker hidden; sorted by speed
    s = d["ships"][0]
    assert s["id"] == "ais-111" and s["ship_type"] == "Cargo" and s["destination"] == "FIHEL"
    assert s["draught_m"] == 8.5 and s["nav_status"] == "Under way using engine"
    assert d["ships"][1]["heading"] == 45.0                      # 511 -> course over ground
    assert "digitraffic" in d["source"]["url"]


def test_live_ships_include_moored_and_filter(client):
    d = client.get("/api/live/ships", params={"moving_only": False}).json()
    assert d["count"] == 3
    d = client.get("/api/live/ships", params={"moving_only": False, "ship_type": "tanker"}).json()
    assert [s["name"] for s in d["ships"]] == ["NORDIC OIL"]
    assert d["ships"][0]["nav_status"] == "Moored"


def test_live_ships_serves_stale_cache_when_provider_fails(client, monkeypatch):
    assert client.get("/api/live/ships").status_code == 200
    def boom():
        raise ConnectionError("down")
    monkeypatch.setattr(live_data, "_fetch_locations", boom)
    monkeypatch.setattr(live_data, "SHIPS_TTL_S", 0)
    d = client.get("/api/live/ships").json()
    assert d["stale"] is True and d["count"] == 2


def test_live_ships_unavailable_without_cache(client, monkeypatch):
    def boom():
        raise ConnectionError("down")
    monkeypatch.setattr(live_data, "_fetch_locations", boom)
    r = client.get("/api/live/ships")
    assert r.status_code == 503 and "unreachable" in r.json()["detail"]


def test_live_data_switch_off(client, monkeypatch):
    monkeypatch.setattr(live_data.config, "LIVE_DATA", False)
    assert client.get("/api/live/ships").status_code == 503
    assert client.get("/api/live/sea-state", params={"lat": 1, "lon": 1}).status_code == 503


def test_sea_state_point(client):
    r = client.get("/api/live/sea-state", params={"lat": 30.1, "lon": -40.2})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["lat"] == 30.0 and d["lon"] == -40.25                # snapped to the 0.25° cache grid
    assert d["wave_height_m"] == 3.0 and d["sea_condition"] == "Rough"
    assert "open-meteo" in d["source"]["url"]


def test_sea_state_validates_coordinates(client):
    assert client.get("/api/live/sea-state", params={"lat": 95, "lon": 0}).status_code == 422


@pytest.mark.parametrize("hs,cond", [(None, "No sea data (land or ice)"), (0.05, "Calm"), (1.0, "Slight"),
                                     (3.0, "Rough"), (5.0, "Very rough"), (7.0, "High"), (20, "Phenomenal")])
def test_sea_condition_scale(hs, cond):
    assert live_data.sea_condition(hs) == cond


def test_speed_loss_monotonic():
    losses = [live_data.speed_loss_fraction(h) for h in (None, 1, 2.5, 3.5, 5, 8)]
    assert losses[0] == losses[1] == 0 and losses == sorted(losses) and losses[-1] <= 0.3


def test_route_weather_by_ports(client):
    r = client.post("/api/live/route-weather", json={"origin": "INNSA", "destination": "NLRTM", "speed_kn": 16, "samples": 12})
    assert r.status_code == 200, r.text
    d = r.json()
    assert len(d["points"]) == 12 and d["distance_nm"] > 5000
    assert d["calm_water_hours"] == pytest.approx(d["distance_nm"] / 16, rel=1e-3)
    assert d["max_wave_m"] >= d["mean_wave_m"] > 0
    assert d["risk"] in {"low", "medium", "high"}
    assert all(0 < p["fraction"] < 1 for p in d["points"])
    # delay = sum of leg times at weather-adjusted speed minus calm time
    leg = d["distance_nm"] / 12
    expect = sum(leg / p["speed_over_ground_kn"] for p in d["points"]) - d["calm_water_hours"]
    assert d["weather_delay_h"] == pytest.approx(expect, abs=0.15)


def test_route_weather_rough_seas_slow_the_ship(monkeypatch):
    monkeypatch.setattr(live_data, "_fetch_sea", lambda pts: [
        {"lat": a, "lon": b, "time": "t", "wave_height_m": 7.0, "wave_period_s": 10, "wave_direction_deg": 0,
         "swell_height_m": 3, "current_kn": None, "current_direction_deg": None, "wind_kn": 45, "wind_direction_deg": 0}
        for a, b in pts])
    d = live_data.route_weather([[0, 0], [0, 10]], speed_kn=15, samples=8)
    assert d["risk"] == "high" and d["worst_sea"] == "High"
    assert d["weather_delay_h"] == pytest.approx(d["calm_water_hours"] * (1 / 0.75 - 1), rel=0.01)


def test_route_weather_with_path_and_errors(client):
    r = client.post("/api/live/route-weather", json={"path": [[50, -5], [45, -10], [40, -12]], "speed_kn": 14})
    assert r.status_code == 200 and r.json()["speed_kn"] == 14
    assert client.post("/api/live/route-weather", json={"speed_kn": 14}).status_code == 400
    assert client.post("/api/live/route-weather", json={"path": [[1, 1]]}).status_code == 400
    assert client.post("/api/live/route-weather", json={"path": [[1, 1], [2, 2]], "speed_kn": 99}).status_code == 422

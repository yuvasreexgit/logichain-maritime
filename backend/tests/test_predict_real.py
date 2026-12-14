"""Real-data ETA replay, honest scenario-model labelling, live-weather input and the new safety rules."""
from datetime import date, timedelta

import pytest

from app.services import eta_model
from tests.conftest import admin_auth, shipment_payload


# ----------------------------------------------------------------- replay of real held-out arrivals
def test_real_arrivals_listed_from_test_days_only(client):
    d = client.get("/api/predict/real-arrivals").json()
    assert d["count"] > 50
    assert "Danish Maritime Authority" in d["attribution"]
    for a in d["arrivals"][:30]:
        assert a["arrival_time"][:10] >= d["test_days_from"]  # never a training day
        assert a["snapshots"] >= 6


def test_real_arrival_detail_points_are_consistent(client):
    a = client.get("/api/predict/real-arrivals?limit=1").json()["arrivals"][0]
    d = client.get(f"/api/predict/real-arrivals/{a['id']}").json()
    assert len(d["points"]) == a["snapshots"]
    left = [p["actual_h"] for p in d["points"]]
    assert left == sorted(left, reverse=True)  # time to arrival shrinks as the ship approaches
    assert all(p["model_h"] is not None for p in d["points"])


def test_model_beats_distance_over_speed_on_replayed_arrivals(client):
    arr = client.get("/api/predict/real-arrivals?limit=1000").json()["arrivals"]
    model = sum(a["model_mae_h"] for a in arr) / len(arr)
    naive = sum(a["naive_mae_h"] for a in arr) / len(arr)
    assert model < naive


def test_unknown_real_arrival_404(client):
    assert client.get("/api/predict/real-arrivals/nope").status_code == 404


# ----------------------------------------------------------------- scenario model: honest + live weather
def test_scenario_model_is_labelled_as_simulated(client):
    info = client.get("/api/predict/model-info").json()
    assert "simulated" in info["data"]
    assert "Scenario model" in info["note"]


@pytest.mark.parametrize("wave,sev", [(0.3, 0.1), (3.5, 0.5), (7.0, 0.95), (12.0, 0.95)])
def test_wave_to_severity_mapping(wave, sev):
    assert eta_model.weather_severity_from_waves(wave) == sev


def test_seasonal_weather_used_when_live_data_off():
    r = eta_model.predict("CNSHA", "NLRTM")  # tests run with LIVE_DATA=0
    assert r["inputs_used"]["weather_source"].startswith("seasonal")
    assert r["inputs_used"]["live_weather"] is None


def test_live_weather_feeds_the_model(monkeypatch):
    from app.services import live_data
    monkeypatch.setattr(eta_model, "live_route_weather", lambda path, dep, sp: {
        "severity": 0.9, "max_wave_m": 6.3, "mean_wave_m": 3.0, "max_wind_kn": 40, "worst_sea": "Very rough",
        "weather_delay_h": 20.0, "source": "test"})
    rough = eta_model.predict("CNSHA", "NLRTM", departure_date=date.today().isoformat())
    calm = eta_model.predict("CNSHA", "NLRTM", departure_date=date.today().isoformat(), weather_severity=0.1)
    assert rough["inputs_used"]["weather_source"].startswith("live")
    assert rough["inputs_used"]["weather_severity"] == 0.9
    assert rough["predicted_delay_h"] > calm["predicted_delay_h"]


def test_no_live_weather_for_far_future_departure(monkeypatch):
    from app import config
    monkeypatch.setattr(config, "LIVE_DATA", True)
    far = (date.today() + timedelta(days=60))
    assert eta_model.live_route_weather([[31.2, 121.5], [51.9, 4.0]], far, 16) is None


# ----------------------------------------------------------------- safety rules
def test_shipments_require_login(client):
    assert client.get("/api/shipments").status_code == 401
    assert client.get("/api/shipments/1").status_code == 401
    assert client.get("/api/shipments", headers=admin_auth(client)).status_code == 200


def test_custody_status_cannot_go_backwards(client, shipper_headers, carrier_headers):
    s = client.post("/api/shipments", json=shipment_payload(), headers=shipper_headers).json()
    ok = lambda ev: client.post(f"/api/shipments/{s['id']}/events", headers=carrier_headers,
                                json={"event_type": ev, "location": "Test port"})
    assert ok("loaded").status_code == 200
    assert ok("in_transit").status_code == 200
    assert ok("transshipment").status_code == 200
    assert ok("in_transit").status_code == 200      # leaving the transshipment port is allowed
    r = ok("booked")
    assert r.status_code == 400 and "cannot go back" in r.json()["detail"]

"""Dashboard KPIs, alerts, live fleet and ports."""
import re
from datetime import datetime

import pytest
from tests.conftest import admin_auth

ISO_Z = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$")


def test_kpis_shape(client):
    k = client.get("/api/dashboard/kpis").json()
    for key in ("active_vessels", "total_vessels", "shipments_in_transit", "avg_predicted_delay_h", "on_time_rate",
                "co2_tonnes_30d", "ebls_issued", "teu_in_transit", "alerts_open", "chain_mode"):
        assert key in k, key
    assert k["chain_mode"] == "simulated"
    assert 0 <= k["active_vessels"] <= k["total_vessels"]
    assert k["total_vessels"] >= 10
    assert 0.0 <= k["on_time_rate"] <= 1.0
    assert k["co2_tonnes_30d"] >= 0
    assert k["ebls_issued"] >= 1
    assert k["shipments_in_transit"] >= 0
    assert isinstance(k["alerts_open"], int)


def test_kpi_counts_consistent_with_lists(client):
    k = client.get("/api/dashboard/kpis").json()
    vessels = client.get("/api/vessels").json()
    ships = client.get("/api/shipments", headers=admin_auth(client)).json()
    assert k["total_vessels"] == len(vessels)
    assert k["ebls_issued"] == sum(1 for s in ships if s["token_id"])
    assert k["shipments_in_transit"] == sum(1 for s in ships if s["status"] != "delivered")


def test_alerts_shape_and_order(client):
    alerts = client.get("/api/alerts").json()
    assert isinstance(alerts, list) and alerts, "seed data includes reefer excursions -> at least one alert"
    rank = {"high": 0, "medium": 1, "low": 2}
    for a in alerts:
        assert set(a) >= {"id", "severity", "type", "title", "message", "vessel_id", "shipment_id", "created_at"}
        assert a["severity"] in rank
        assert a["type"] in {"delay", "temperature", "congestion", "weather"}
    assert [rank[a["severity"]] for a in alerts] == sorted(rank[a["severity"]] for a in alerts)
    ids = [a["id"] for a in alerts]
    assert len(ids) == len(set(ids))


def test_reefer_temperature_excursion_alert(client):
    temp = [a for a in client.get("/api/alerts").json() if a["type"] == "temperature"]
    assert temp, "seed injects reefer power-failure excursions"
    for a in temp:
        assert a["severity"] == "high" and a["shipment_id"] is not None
        d = client.get(f"/api/shipments/{a['shipment_id']}", headers=admin_auth(client)).json()
        assert d["cargo_type"] == "reefer" and d["temperature"]
        assert max(abs(t["temp_c"] - d["temp_setpoint_c"]) for t in d["temperature"]) > 2.5


def test_fleet_shape(client):
    vessels = client.get("/api/vessels").json()
    assert len(vessels) >= 10
    for v in vessels:
        for k in ("id", "imo", "name", "type", "teu_capacity", "lat", "lon", "speed_kn", "heading", "status",
                  "origin", "destination", "departed_at", "eta_scheduled", "eta_predicted", "predicted_delay_h",
                  "delay_risk", "progress", "weather_severity"):
            assert k in v, k
        assert "_features" not in v and "_eta_sched_dt" not in v
        assert -90 <= v["lat"] <= 90 and -180 <= v["lon"] <= 180
        assert 0 <= v["heading"] < 360
        assert 0 <= v["progress"] <= 1
        assert v["status"] in {"underway", "at_port", "anchored"}
        assert v["delay_risk"] in {"low", "medium", "high"}
        assert 0 <= v["weather_severity"] <= 1
        for k in ("departed_at", "eta_scheduled", "eta_predicted"):
            assert ISO_Z.match(v[k]), (k, v[k])
        if v["status"] == "at_port":
            assert v["speed_kn"] == 0
        assert datetime.fromisoformat(v["eta_scheduled"].replace("Z", "+00:00")) >= \
            datetime.fromisoformat(v["departed_at"].replace("Z", "+00:00"))


def test_vessel_detail_and_404(client):
    v = client.get("/api/vessels/1").json()
    assert v["id"] == 1
    assert len(v["route"]) >= 2
    assert isinstance(v["shipments"], list)
    assert all(s["vessel_id"] == 1 for s in v["shipments"])
    assert client.get("/api/vessels/9999").status_code == 404


def test_ports_shape(client):
    ports = client.get("/api/ports").json()
    assert len(ports) >= 10
    codes = [p["code"] for p in ports]
    assert len(codes) == len(set(codes))
    assert {"INNSA", "NLRTM", "CNSHA", "SGSIN"} <= set(codes)
    for p in ports:
        assert set(p) >= {"code", "name", "country", "lat", "lon", "congestion_index", "avg_wait_h"}
        assert re.match(r"^[A-Z]{5}$", p["code"])
        assert 0.05 <= p["congestion_index"] <= 0.98
        assert p["avg_wait_h"] >= 0


@pytest.mark.parametrize("path", ["/api/dashboard/kpis", "/api/alerts", "/api/vessels", "/api/ports",
                                  "/api/blockchain/status"])
def test_read_endpoints_are_public(client, path):
    assert client.get(path).status_code == 200

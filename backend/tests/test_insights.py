"""Prediction intervals, reports summary and notifications feed."""
from __future__ import annotations

import re
from datetime import datetime

import pytest

PREDICT = {"origin": "CNSHA", "destination": "NLRTM", "vessel_type": "container", "teu_capacity": 14000,
           "vessel_age_years": 6, "departure_date": "2026-01-15", "speed_kn": 17}


def test_predict_has_interval(client):
    r = client.post("/api/predict/delay", json=PREDICT)
    assert r.status_code == 200, r.text
    d = r.json()
    for k in ("predicted_delay_h", "delay_risk", "eta_predicted", "contributions"):
        assert k in d
    assert d["interval_level"] == 80
    assert d["interval_low_h"] <= d["predicted_delay_h"] <= d["interval_high_h"]
    assert d["interval_high_h"] - d["interval_low_h"] > 1
    assert d["eta_interval_low"] <= d["eta_predicted"] <= d["eta_interval_high"]


@pytest.mark.parametrize("ws", [0.1, 0.9])
def test_interval_brackets_prediction_for_various_inputs(client, ws):
    d = client.post("/api/predict/delay", json={**PREDICT, "weather_severity": ws}).json()
    assert d["interval_low_h"] <= d["predicted_delay_h"] <= d["interval_high_h"]


def test_model_info_reports_coverage(client):
    d = client.get("/api/predict/model-info").json()
    assert d["interval_level"] == 80
    assert 75 <= d["interval_coverage_pct"] <= 85
    assert 85 <= d["intervals"]["levels"]["90"]["coverage_pct"] <= 95
    assert "conformal" in d["intervals"]["method"]


def test_reports_requires_auth(client):
    assert client.get("/api/reports/summary").status_code in (401, 403)


@pytest.mark.parametrize("days", [7, 30, 90])
def test_reports_summary_shape(client, admin_headers, days):
    r = client.get(f"/api/reports/summary?days={days}", headers=admin_headers)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["period_days"] == days
    for k in ("shipments", "fleet", "alerts", "inventory", "blockchain", "top_delayed_vessels"):
        assert k in d
    assert d["shipments"]["total"] == sum(d["shipments"]["by_status"].values())
    assert 0 <= d["fleet"]["on_time_pct"] <= 100
    assert d["fleet"]["co2_t"] >= d["fleet"]["fuel_t"] >= 0
    assert len(d["top_delayed_vessels"]) <= 5
    delays = [v["predicted_delay_h"] for v in d["top_delayed_vessels"]]
    assert delays == sorted(delays, reverse=True)
    assert d["blockchain"]["tx_in_period"] == sum(d["blockchain"]["by_action"].values())


def test_reports_scale_with_period(client, admin_headers):
    a = client.get("/api/reports/summary?days=7", headers=admin_headers).json()
    b = client.get("/api/reports/summary?days=90", headers=admin_headers).json()
    assert b["fleet"]["fuel_t"] >= a["fleet"]["fuel_t"]
    assert b["blockchain"]["tx_in_period"] >= a["blockchain"]["tx_in_period"]


def test_notifications_requires_auth(client):
    assert client.get("/api/notifications").status_code in (401, 403)


def test_notifications_shape_and_order(client, shipper_headers, new_shipment):
    s = new_shipment()
    r = client.get("/api/notifications?limit=30", headers=shipper_headers)
    assert r.status_code == 200, r.text
    items = r.json()
    assert 0 < len(items) <= 30
    ids = [i["id"] for i in items]
    assert len(ids) == len(set(ids))
    for it in items:
        for k in ("id", "kind", "severity", "title", "body", "at", "link"):
            assert k in it
        assert it["link"].startswith("/")
        assert re.fullmatch(r"/(shipments/\d+|fleet|ledger)", it["link"]), it["link"]
    ts = [datetime.fromisoformat(i["at"].replace("Z", "+00:00")) for i in items]
    assert ts == sorted(ts, reverse=True)
    mint = [i for i in items if i["kind"] == "ebl_minted" and i.get("ebl_number") == s["ebl_number"]]
    assert mint and mint[0]["link"] == f"/shipments/{s['id']}"


def test_notifications_ids_stable(client, admin_headers):
    a = {i["id"] for i in client.get("/api/notifications", headers=admin_headers).json() if i["id"].startswith("tx:")}
    b = {i["id"] for i in client.get("/api/notifications", headers=admin_headers).json() if i["id"].startswith("tx:")}
    assert a == b

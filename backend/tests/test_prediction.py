"""XGBoost delay / ETA prediction with SHAP-style explanations."""
from datetime import datetime

import pytest

from app.services import eta_model

BASE = {"origin": "INNSA", "destination": "NLRTM", "vessel_type": "container", "teu_capacity": 14000,
        "vessel_age_years": 8, "speed_kn": 17}


def predict(client, **kw):
    r = client.post("/api/predict/delay", json={**BASE, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def test_predict_shape(client):
    p = predict(client, departure_date="2026-12-05", weather_severity=0.4, origin_congestion=0.5,
                dest_congestion=0.3)
    for k in ("predicted_delay_h", "delay_risk", "scheduled_transit_days", "eta_scheduled", "eta_predicted",
              "distance_nm", "route_via", "route_name", "inputs_used", "contributions"):
        assert k in p, k
    assert p["delay_risk"] in {"low", "medium", "high"}
    assert p["delay_risk"] == eta_model.risk_level(p["predicted_delay_h"])
    assert p["inputs_used"] == {"weather_severity": 0.4, "weather_source": "entered by user", "live_weather": None,
                                "origin_congestion": 0.5, "dest_congestion": 0.3, "month": 12}
    assert 4000 < p["distance_nm"] < 12000
    assert 8 < p["scheduled_transit_days"] < 40
    sched, pred = (datetime.fromisoformat(p[k]) for k in ("eta_scheduled", "eta_predicted"))
    assert (pred - sched).total_seconds() / 3600 == pytest.approx(p["predicted_delay_h"], abs=0.1)


def test_contributions_sum_to_prediction(client):
    p = predict(client, departure_date="2026-07-10")
    contribs = p["contributions"]
    assert contribs[0]["feature"] == "baseline"
    assert all({"feature", "label", "impact_h"} <= set(c) for c in contribs)
    total = sum(c["impact_h"] for c in contribs)
    # small contributions (<0.05 h) are dropped and values rounded, so allow a little slack
    assert total == pytest.approx(p["predicted_delay_h"], abs=1.0)
    rest = [abs(c["impact_h"]) for c in contribs[1:]]
    assert rest == sorted(rest, reverse=True), "explanations sorted by absolute impact"
    labels = [c["label"] for c in contribs[1:]]
    assert len(labels) == len(set(labels)), "month_sin/month_cos must be grouped under one 'Season' label"


@pytest.mark.parametrize("risk_delay,level", [(0, "low"), (19.9, "low"), (20, "medium"), (39.9, "medium"),
                                              (40, "high"), (-5, "low")])
def test_risk_level_thresholds(risk_delay, level):
    assert eta_model.risk_level(risk_delay) == level


def test_seasonal_weather_rules():
    assert eta_model.seasonal_weather(7, "INNSA", "NLRTM") > eta_model.seasonal_weather(4, "INNSA", "NLRTM")
    assert eta_model.seasonal_weather(1, "CNSHA", "USLAX") > eta_model.seasonal_weather(5, "CNSHA", "USLAX")
    assert eta_model.seasonal_weather(4, "INNSA", "NLRTM") == pytest.approx(0.3)


def test_monsoon_increases_delay_on_nhava_sheva_rotterdam(client):
    """SW monsoon (Jul) on an Indian-Ocean lane must predict more delay than the calm inter-monsoon (Apr).

    Note: January is *also* a high-risk month on this lane (North-Sea winter storms at Rotterdam),
    so both July and January are compared against April rather than against each other.
    """
    jul = predict(client, departure_date="2026-07-15")
    jan = predict(client, departure_date="2026-01-15")
    apr = predict(client, departure_date="2026-04-15")
    assert jul["inputs_used"]["weather_severity"] > apr["inputs_used"]["weather_severity"]
    assert jul["predicted_delay_h"] > apr["predicted_delay_h"] + 3
    assert jan["predicted_delay_h"] > apr["predicted_delay_h"]
    labels = {c["label"] for c in jul["contributions"]}
    assert "Monsoon exposure" in labels


def test_monsoon_effect_holds_with_fixed_weather(client):
    """Even with identical weather severity the monsoon flag pushes July above April."""
    jul = predict(client, departure_date="2026-07-15", weather_severity=0.5)
    apr = predict(client, departure_date="2026-04-15", weather_severity=0.5)
    assert jul["predicted_delay_h"] > apr["predicted_delay_h"]


def test_congestion_increases_delay(client):
    low = predict(client, departure_date="2026-04-15", origin_congestion=0.1, dest_congestion=0.1)
    high = predict(client, departure_date="2026-04-15", origin_congestion=0.9, dest_congestion=0.9)
    assert high["predicted_delay_h"] > low["predicted_delay_h"] + 10


def test_route_via_cape_is_longer(client):
    suez = predict(client, departure_date="2026-04-15", route_via="suez")
    cape = predict(client, departure_date="2026-04-15", route_via="cape")
    assert suez["route_via"] == "suez" and cape["route_via"] == "cape"
    assert cape["distance_nm"] > suez["distance_nm"] * 1.2


@pytest.mark.parametrize("body,status", [
    ({"origin": "XXXXX"}, 400),
    ({"destination": "INNSA"}, 400),
    ({"weather_severity": 1.5}, 422),
    ({"vessel_type": "submarine"}, 422),
    ({"speed_kn": 3}, 422),
])
def test_predict_validation(client, body, status):
    assert client.post("/api/predict/delay", json={**BASE, **body}).status_code == status


def test_model_info(client):
    info = client.get("/api/predict/model-info").json()
    assert info["model"] == "XGBoost Regressor"
    assert info["trained_on"] > 1000
    m = info["metrics"]
    for k in ("mae_h", "rmse_h", "r2", "baseline_mae_h"):
        assert isinstance(m[k], (int, float)), k
    assert m["mae_h"] < m["baseline_mae_h"], "model must beat the predict-the-mean baseline"
    assert m["mae_h"] <= m["rmse_h"]
    assert 0.3 < m["r2"] <= 1.0
    fi = info["feature_importance"]
    assert len(fi) >= 10
    assert sum(f["importance"] for f in fi) == pytest.approx(1.0, abs=0.01)
    datetime.fromisoformat(info["trained_at"])


# --------------------------------------------------------------------------- real-data validation (ml/ais_real.py)
def test_real_validation_endpoint(client):
    from app.config import MODEL_DIR
    r = client.get("/api/predict/real-validation")
    if not (MODEL_DIR / "eta_real_meta.json").exists():
        assert r.status_code == 404
        pytest.skip("real AIS validation not run")
    assert r.status_code == 200
    d = r.json()
    assert d["n_arrivals"] > 0 and d["n_snapshots"] > d["n_arrivals"]
    m = d["metrics"]
    for k in ("model", "baseline_naive_speed", "baseline_reported_eta", "model_on_eta_subset"):
        assert m[k]["mae_h"] >= 0
    # the learned model must beat the naive distance/speed rule on unseen days
    assert m["model"]["mae_h"] < m["baseline_naive_speed"]["mae_h"]
    assert "Danish Maritime Authority" in d["attribution"]

"""Vessel delay / ETA prediction service (XGBoost + SHAP-style contributions)."""
from __future__ import annotations

import json
import threading
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
import xgboost as xgb

from ..config import MODEL_DIR
from ..reference_data import PORT_INDEX
from . import routing

_lock = threading.Lock()
_booster: xgb.Booster | None = None
_meta: dict | None = None


def _load():
    global _booster, _meta
    with _lock:
        if _booster is not None:
            return
        model_path, meta_path = MODEL_DIR / "eta_xgb.json", MODEL_DIR / "eta_meta.json"
        if not model_path.exists():
            from ml.train_eta import train
            train(verbose=False)
        b = xgb.Booster()
        b.load_model(model_path)
        _meta = json.loads(meta_path.read_text())
        _booster = b


def model_info() -> dict:
    _load()
    out = {k: _meta[k] for k in ("model", "trained_on", "metrics", "feature_importance", "trained_at")}
    out["data"] = "simulated voyages (ml/synth.py)"
    out["note"] = MODEL_NOTE
    iv = _meta.get("intervals")
    if iv:
        lvl = iv["levels"][str(iv["default_level"])]
        out["intervals"] = iv
        out["interval_level"] = iv["default_level"]
        out["interval_coverage_pct"] = lvl["coverage_pct"]
        out["interval_avg_width_h"] = lvl["avg_width_h"]
    return out


def interval(delay_h: float, level: int | None = None) -> tuple[float, float, int] | None:
    """Split-conformal prediction interval [delay - q, delay + q]; q is calibrated per risk band (see
    ml/train_eta.calibrate_intervals). Returns None if the model metadata has no calibration."""
    _load()
    iv = (_meta or {}).get("intervals")
    if not iv:
        return None
    level = level or iv["default_level"]
    lv = iv["levels"].get(str(level))
    if not lv:
        return None
    band = lv["bands"].get(risk_level(delay_h))
    q = band["half_width_h"] if band else lv["half_width_h"]
    return round(delay_h - q, 1), round(delay_h + q, 1), int(level)


def risk_level(delay_h: float) -> str:
    return "high" if delay_h >= 40 else "medium" if delay_h >= 20 else "low"


def seasonal_weather(month: int, origin: str, destination: str) -> float:
    from ml.synth import INDIAN_OCEAN, NORTH
    w = 0.3
    if month in (6, 7, 8, 9) and (origin in INDIAN_OCEAN or destination in INDIAN_OCEAN):
        w += 0.3
    if month in (12, 1, 2) and (origin in NORTH or destination in NORTH):
        w += 0.3
    return round(min(w, 0.95), 2)


MODEL_NOTE = ("Scenario model: trained on simulated voyages whose delays follow published drivers (port congestion, "
              "monsoon, winter storms, canal queues, Red Sea). Use it for what-if planning; its accuracy on real "
              "ocean voyages is not measured. The real-data model is the Danish AIS ETA model.")
LIVE_WEATHER_DAYS = 14  # Open-Meteo marine forecasts reach about 16 days ahead


def weather_severity_from_waves(max_wave_m: float) -> float:
    """Map the worst forecast wave height on the route to the model's 0-1 weather-severity scale.
    0.1 = calm (< 0.7 m) ... 0.95 = very rough (>= 6.65 m); linear in between (max_wave / 7)."""
    return round(min(0.95, max(0.1, max_wave_m / 7.0)), 2)


def live_route_weather(path, dep: date, speed_kn: float) -> dict | None:
    """Live wave/wind forecast along the route when the departure is inside the forecast window."""
    from ..config import LIVE_DATA
    days = (dep - datetime.now(timezone.utc).date()).days
    if not LIVE_DATA or not (0 <= days <= LIVE_WEATHER_DAYS):
        return None
    try:
        from . import live_data
        w = live_data.route_weather([list(p) for p in path], speed_kn, 16)
    except Exception:  # network down / feed error: fall back to the seasonal average
        return None
    if w.get("max_wave_m") is None:
        return None
    return {"severity": weather_severity_from_waves(w["max_wave_m"]), "max_wave_m": w["max_wave_m"],
            "mean_wave_m": w.get("mean_wave_m"), "max_wind_kn": w.get("max_wind_kn"), "worst_sea": w.get("worst_sea"),
            "weather_delay_h": w.get("weather_delay_h"), "source": "Open-Meteo Marine + Forecast API"}


def predict(origin: str, destination: str, vessel_type: str = "container", teu_capacity: int = 8000,
            vessel_age_years: int = 8, departure_date: str | date | None = None, speed_kn: float = 17.0,
            weather_severity: float | None = None, origin_congestion: float | None = None,
            dest_congestion: float | None = None, route_via: str = "auto") -> dict:
    from ml.synth import FEATURE_LABELS, FEATURES, build_features

    _load()
    if origin not in PORT_INDEX or destination not in PORT_INDEX:
        raise ValueError("Unknown port code")
    if origin == destination:
        raise ValueError("Origin and destination must differ")
    if isinstance(departure_date, str) and departure_date:
        dep = datetime.fromisoformat(departure_date[:10]).date()
    elif isinstance(departure_date, date):
        dep = departure_date
    else:
        dep = datetime.now(timezone.utc).date()

    restr = {"auto": [], "suez": ["panama"], "cape": ["suez", "babalmandab", "panama"],
             "panama": ["suez", "babalmandab"]}.get(route_via, [])
    r = routing.sea_route(origin, destination, restr) or routing.sea_route(origin, destination)
    via = routing.route_via_category(r["passages"])
    red_sea = "babalmandab" in r["passages"]
    oc = PORT_INDEX[origin][5] if origin_congestion is None else origin_congestion
    dc = PORT_INDEX[destination][5] if dest_congestion is None else dest_congestion
    live_wx = None
    if weather_severity is not None:
        ws, ws_source = weather_severity, "entered by user"
    else:
        live_wx = live_route_weather(r["path"], dep, speed_kn)
        if live_wx:
            ws, ws_source = live_wx["severity"], "live forecast (Open-Meteo) along the route"
        else:
            ws, ws_source = seasonal_weather(dep.month, origin, destination), "seasonal average (no live forecast)"

    f = build_features(origin, destination, r["distance_nm"], via, red_sea, vessel_type, teu_capacity or 0,
                       vessel_age_years, speed_kn, dep.month, ws, oc, dc)
    X = pd.DataFrame([f])[FEATURES]
    dm = xgb.DMatrix(X)
    delay = float(_booster.predict(dm)[0])
    contribs = _booster.predict(dm, pred_contribs=True)[0]  # last column = bias

    grouped: dict[str, float] = {}
    for feat, val in zip(FEATURES, contribs[:-1]):
        label = FEATURE_LABELS[feat]
        grouped[label] = grouped.get(label, 0.0) + float(val)
    contributions = sorted(
        ({"feature": k, "label": k, "impact_h": round(v, 2)} for k, v in grouped.items() if abs(v) >= 0.05),
        key=lambda x: -abs(x["impact_h"]),
    )
    contributions.insert(0, {"feature": "baseline", "label": "Fleet average (baseline)",
                             "impact_h": round(float(contribs[-1]), 2)})

    transit_days = r["distance_nm"] / (speed_kn * 24) + sum(routing.PASSAGE_DELAY_D.get(p, 0) for p in r["passages"])
    dep_dt = datetime(dep.year, dep.month, dep.day, 8, tzinfo=timezone.utc)
    eta_sched = dep_dt + timedelta(days=transit_days)
    eta_pred = eta_sched + timedelta(hours=delay)
    iv = interval(delay)
    extra = {}
    if iv:
        lo, hi, lvl = iv
        extra = {"interval_low_h": lo, "interval_high_h": hi, "interval_level": lvl,
                 "eta_interval_low": (eta_sched + timedelta(hours=lo)).isoformat(),
                 "eta_interval_high": (eta_sched + timedelta(hours=hi)).isoformat()}
    return {
        "predicted_delay_h": round(delay, 1),
        "delay_risk": risk_level(delay),
        "scheduled_transit_days": round(transit_days, 2),
        "eta_scheduled": eta_sched.isoformat(),
        "eta_predicted": eta_pred.isoformat(),
        "distance_nm": round(r["distance_nm"], 1),
        "route_via": via,
        "route_name": routing.route_name(r["passages"]),
        "inputs_used": {"weather_severity": ws, "weather_source": ws_source, "live_weather": live_wx,
                        "origin_congestion": round(oc, 2), "dest_congestion": round(dc, 2), "month": dep.month},
        "model_note": MODEL_NOTE,
        "contributions": contributions,
        **extra,
    }


def predict_many(rows: list[dict]) -> np.ndarray:
    """Batch prediction from already-built feature dicts (used by the fleet simulator)."""
    from ml.synth import FEATURES
    _load()
    return _booster.predict(xgb.DMatrix(pd.DataFrame(rows)[FEATURES]))

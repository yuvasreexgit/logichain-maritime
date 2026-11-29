"""Container demand forecasting per trade lane (TEU / week).

Model: XGBoost on autoregressive lag features (t-1..t-4, t-52), rolling statistics and
week-of-year seasonality, forecast recursively. Accuracy is reported as MAPE on a
12-week hold-out; prediction intervals widen with horizon using hold-out residuals.
"""
from __future__ import annotations

import math
import threading
from datetime import date, timedelta

import numpy as np
import pandas as pd
import xgboost as xgb

from ..reference_data import PORT_INDEX

_cache: dict = {}
_lock = threading.Lock()
HOLDOUT = 12
LAGS = [1, 2, 3, 4, 52]


def lanes():
    from ml.synth import LANES
    return [{"lane": f"{o}-{d}", "origin": o, "destination": d,
             "label": f"{PORT_INDEX[o][1]} → {PORT_INDEX[d][1]}"} for o, d, *_ in LANES]


def _features(values: list[float], weeks: list[date], i: int) -> dict:
    woy = weeks[i].isocalendar()[1]
    f = {f"lag_{l}": values[i - l] for l in LAGS}
    f["roll4"] = float(np.mean(values[i - 4:i]))
    f["roll12"] = float(np.mean(values[i - 12:i]))
    f["woy_sin"] = math.sin(2 * math.pi * woy / 52)
    f["woy_cos"] = math.cos(2 * math.pi * woy / 52)
    f["woy"] = woy
    f["t"] = i
    return f


def _fit(values, weeks, end):
    X = [_features(values, weeks, i) for i in range(52, end)]
    y = values[52:end]
    m = xgb.XGBRegressor(n_estimators=300, max_depth=3, learning_rate=0.05, subsample=0.9, random_state=1)
    m.fit(pd.DataFrame(X), np.array(y))
    return m


def _recursive(model, values, weeks, start, horizon):
    vals, wks = list(values[:start]), list(weeks[:start])
    out = []
    for _ in range(horizon):
        wks.append(wks[-1] + timedelta(weeks=1))
        vals.append(0.0)
        i = len(vals) - 1
        p = float(model.predict(pd.DataFrame([_features(vals, wks, i)]))[0])
        vals[i] = p
        out.append((wks[i], p))
    return out


def forecast(lane: str, weeks: int = 12) -> dict:
    from ml.synth import LANES, lane_series

    weeks = max(1, min(int(weeks), 26))
    spec = next(((o, d, b, g) for o, d, b, g in LANES if f"{o}-{d}" == lane), None)
    if not spec:
        raise ValueError(f"Unknown lane '{lane}'")
    key = (lane, weeks, date.today().isoformat())
    with _lock:
        if key in _cache:
            return _cache[key]
    hist = lane_series(*spec)
    values = [float(h["teu"]) for h in hist]
    wk = [date.fromisoformat(h["week"]) for h in hist]
    n = len(values)

    # 1) honest evaluation on the last HOLDOUT weeks
    m_eval = _fit(values, wk, n - HOLDOUT)
    preds = _recursive(m_eval, values, wk, n - HOLDOUT, HOLDOUT)
    actual = np.array(values[n - HOLDOUT:])
    p = np.array([v for _, v in preds])
    mape = float(np.mean(np.abs(actual - p) / actual))
    resid_sd = float(np.std((actual - p) / actual))

    # 2) refit on everything and forecast the future
    m = _fit(values, wk, n)
    fut = _recursive(m, values, wk, n, weeks)
    fc = []
    for h, (w, v) in enumerate(fut, start=1):
        band = 1.645 * max(resid_sd, 0.02) * math.sqrt(h) * v
        fc.append({"week": w.isoformat(), "teu": round(v), "lower": round(v - band), "upper": round(v + band)})

    recent = float(np.mean(values[-12:]))
    peak = max(fc, key=lambda x: x["teu"])
    fmean = float(np.mean([x["teu"] for x in fc]))
    change = (fmean - recent) / recent * 100
    cap_per_sailing = 14000 * 0.85
    need = math.ceil(peak["teu"] / cap_per_sailing)
    have = math.ceil(recent / cap_per_sailing)
    if need > have:
        rec = (f"Demand expected to peak at {peak['teu']:,} TEU in the week of {peak['week']} "
               f"({change:+.1f}% vs last 12 weeks). Plan {need - have} extra sailing(s) "
               f"(14k TEU @ 85% utilisation) and pre-position empty containers at {PORT_INDEX[spec[0]][1]}.")
    elif change < -5:
        rec = (f"Demand softening ({change:+.1f}% vs last 12 weeks). Consider blank sailings or slow steaming "
               f"to cut fuel and CO₂ while protecting rates.")
    else:
        rec = (f"Demand stable ({change:+.1f}% vs last 12 weeks). Current capacity of ~{have} weekly sailing(s) "
               f"is sufficient; peak week {peak['week']} at {peak['teu']:,} TEU.")
    result = {
        "lane": lane, "unit": "TEU/week", "label": f"{PORT_INDEX[spec[0]][1]} → {PORT_INDEX[spec[1]][1]}",
        "history": hist[-52:], "forecast": fc,
        "metrics": {"mape": round(mape, 4), "holdout_weeks": HOLDOUT, "model": "XGBoost (lags + seasonality, recursive)"},
        "recommendation": rec,
    }
    with _lock:
        _cache[key] = result
    return result

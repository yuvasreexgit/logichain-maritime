"""Container demand forecasting.

Two kinds of series:
- REAL monthly port volumes (Port of Los Angeles, Port of Long Beach; see ml/port_stats.py).
  XGBoost on scale-free lag features (t-1..t-3, t-12, divided by the trailing 12-month mean) and
  month-of-year seasonality, forecast recursively. Accuracy = MAPE on the last 12 real months, compared
  with the "same month last year" baseline.
- Simulated weekly trade-lane demand (ml/synth.py): XGBoost on lags t-1..t-4, t-52, rolling statistics
  and week-of-year seasonality; MAPE on a 12-week hold-out.
Prediction intervals widen with the horizon using hold-out residuals.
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
    """Forecastable series: REAL monthly port volumes first, then the simulated weekly trade lanes."""
    from ml.synth import LANES
    sim = [{"lane": f"{o}-{d}", "origin": o, "destination": d, "kind": "simulated", "freq": "week",
            "label": f"{PORT_INDEX[o][1]} → {PORT_INDEX[d][1]}",
            "source": "Simulated weekly lane demand (ml/synth.py)"} for o, d, *_ in LANES]
    return real_series() + sim


# --------------------------------------------------------------------------- real monthly port volumes
REAL_SERIES = {"TOTAL": ("total_teu", "total TEU"), "IMPORTS": ("loaded_imports", "loaded imports"),
               "EMPTYOUT": ("empty_exports", "empty containers shipped out")}
REAL_LAGS = [1, 2, 3, 12]
REAL_HOLDOUT = 12
REAL_MAX_HORIZON = 24


def real_series() -> list[dict]:
    from ml.port_stats import PORT_NAMES, SOURCES
    return [{"lane": f"{port}-{key}", "port": port, "series": col, "kind": "real", "freq": "month",
             "label": f"{PORT_NAMES[port]} · {name} (real)", "source": SOURCES[port]}
            for port in PORT_NAMES for key, (col, name) in REAL_SERIES.items()]


def _real_features(vals: list[float], months: list[int], i: int) -> tuple[dict, float]:
    """Scale-free features: everything is divided by the trailing 12-month mean, so the model learns the
    SHAPE of demand (seasonality, momentum) and the level comes from the data itself. This lets the
    tree model follow long-term growth it never saw in training (trees cannot extrapolate raw levels)."""
    base = float(np.mean(vals[i - 12:i]))
    f = {f"lag_{l}": vals[i - l] / base for l in REAL_LAGS}
    f["roll3"] = float(np.mean(vals[i - 3:i])) / base
    m = months[i]
    f["m_sin"], f["m_cos"], f["month"] = math.sin(2 * math.pi * m / 12), math.cos(2 * math.pi * m / 12), m
    return f, base


def _real_fit(vals, months, end):
    X, y = [], []
    for i in range(13, end):
        f, base = _real_features(vals, months, i)
        X.append(f)
        y.append(vals[i] / base)
    m = xgb.XGBRegressor(n_estimators=300, max_depth=3, learning_rate=0.05, subsample=0.9, random_state=1)
    m.fit(pd.DataFrame(X), np.array(y))
    return m


def _real_recursive(model, vals, months, start, horizon):
    v, ms, out = list(vals[:start]), list(months[:start]), []
    for _ in range(horizon):
        ms.append(ms[-1] % 12 + 1)
        v.append(0.0)
        i = len(v) - 1
        f, base = _real_features(v, ms, i)
        v[i] = float(model.predict(pd.DataFrame([f]))[0]) * base
        out.append(v[i])
    return out


def _add_months(iso: str, k: int) -> str:
    d = date.fromisoformat(iso)
    y, m = divmod(d.month - 1 + k, 12)
    return date(d.year + y, m + 1, 1).isoformat()


def forecast_real(lane: str, months: int = 12) -> dict:
    from ml.port_stats import load

    spec = next((s for s in real_series() if s["lane"] == lane), None)
    if not spec:
        raise ValueError(f"Unknown series '{lane}'")
    months = max(1, min(int(months), REAL_MAX_HORIZON))
    df = load()
    g = df[df.port == spec["port"]].sort_values(["year", "month"])
    vals = g[spec["series"]].astype(float).tolist()
    mon = g["month"].astype(int).tolist()
    starts = g["month_start"].tolist()
    key = (lane, months, starts[-1])
    with _lock:
        if key in _cache:
            return _cache[key]
    n, H = len(vals), REAL_HOLDOUT

    # 1) honest evaluation: hide the last 12 real months, forecast them, compare with what happened
    m_eval = _real_fit(vals, mon, n - H)
    pred = np.array(_real_recursive(m_eval, vals, mon, n - H, H))
    actual = np.array(vals[n - H:])
    mape = float(np.mean(np.abs(actual - pred) / actual))
    naive = np.array(vals[n - H - 12:n - 12])          # baseline: "same month last year"
    naive_mape = float(np.mean(np.abs(actual - naive) / actual))
    resid_sd = float(np.std((actual - pred) / actual))

    # 2) refit on all real months and forecast the future
    m = _real_fit(vals, mon, n)
    fut = _real_recursive(m, vals, mon, n, months)
    fc = []
    for h, v in enumerate(fut, start=1):
        band = 1.645 * max(resid_sd, 0.02) * math.sqrt(h) * v
        fc.append({"week": _add_months(starts[-1], h), "teu": round(v), "lower": round(v - band), "upper": round(v + band)})

    hist = [{"week": s, "teu": round(v)} for s, v in zip(starts[-36:], vals[-36:])]
    holdout = [{"week": s, "actual": round(a), "predicted": round(p)} for s, a, p in zip(starts[n - H:], actual, pred)]
    recent = float(np.mean(vals[-12:]))
    fmean = float(np.mean([x["teu"] for x in fc]))
    change = (fmean - recent) / recent * 100
    peak = max(fc, key=lambda x: x["teu"])
    what = spec["label"].replace(" (real)", "")
    if spec["series"] == "empty_exports":
        rec = (f"{what}: about {fmean:,.0f} empty TEU a month expected to leave ({change:+.1f}% vs the last 12 months). "
               f"These are empties being sent back to Asia; plan repositioning capacity, with the peak "
               f"around {peak['week'][:7]} ({peak['teu']:,} TEU).")
    elif change > 3:
        rec = (f"{what} is forecast to grow {change:+.1f}% vs the last 12 months, peaking around {peak['week'][:7]} "
               f"at {peak['teu']:,} TEU. Plan extra berth, yard and chassis capacity ahead of the peak.")
    elif change < -3:
        rec = (f"{what} is forecast to soften ({change:+.1f}% vs the last 12 months). Expect blank sailings; "
               f"slow steaming can cut fuel and CO₂ while volumes are lower.")
    else:
        rec = (f"{what} is forecast to stay stable ({change:+.1f}% vs the last 12 months); "
               f"peak month {peak['week'][:7]} at {peak['teu']:,} TEU.")
    result = {
        "lane": lane, "kind": "real", "freq": "month", "unit": "TEU/month", "label": spec["label"],
        "source": spec["source"], "last_actual": starts[-1],
        "history": hist, "forecast": fc, "holdout": holdout,
        "metrics": {"mape": round(mape, 4), "holdout_weeks": H, "holdout_months": H,
                    "baseline": "same month last year", "baseline_mape": round(naive_mape, 4),
                    "months_of_data": n, "model": "XGBoost (scale-free lags + seasonality, recursive)"},
        "recommendation": rec,
    }
    with _lock:
        _cache[key] = result
    return result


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
    """Forecast one series. Real port series are monthly (`weeks` is then the number of months)."""
    from ml.synth import LANES, lane_series

    if any(s["lane"] == lane for s in real_series()):
        return forecast_real(lane, weeks)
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
        "lane": lane, "kind": "simulated", "freq": "week", "source": "Simulated weekly lane demand (ml/synth.py)",
        "unit": "TEU/week", "label": f"{PORT_INDEX[spec[0]][1]} → {PORT_INDEX[spec[1]][1]}",
        "history": hist[-52:], "forecast": fc,
        "metrics": {"mape": round(mape, 4), "holdout_weeks": HOLDOUT, "model": "XGBoost (lags + seasonality, recursive)"},
        "recommendation": rec,
    }
    with _lock:
        _cache[key] = result
    return result

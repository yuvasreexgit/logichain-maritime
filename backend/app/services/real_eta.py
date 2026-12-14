"""Replay real arrivals from the held-out AIS test days with the REAL-data ETA model.

The model in ml/models/eta_real_xgb.json was trained by ml/ais_real.py on Danish Maritime Authority AIS data
(10-13 Feb 2025) and never saw the test days (14-16 Feb 2025). This service lets a user pick one real
test arrival and see, at every 30-minute snapshot before the ship stopped, what the model predicted
against what really happened, next to the two baselines (distance / speed and the crew's own ETA).
"""
from __future__ import annotations

import json
import math
import threading

import numpy as np
import pandas as pd
import xgboost as xgb

from ..config import DATA_DIR, MODEL_DIR

_lock = threading.Lock()
_state: dict | None = None
MIN_SNAPSHOTS = 6


def _f(x, nd=2):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), nd)


def _load() -> dict:
    global _state
    with _lock:
        if _state is not None:
            return _state
        from ml.ais_real import FEATURES, _prep

        meta = json.loads((MODEL_DIR / "eta_real_meta.json").read_text(encoding="utf-8"))
        model = xgb.XGBRegressor()
        model.load_model(MODEL_DIR / "eta_real_xgb.json")
        s = _prep(pd.read_csv(DATA_DIR / "ais_snapshots.csv.gz", parse_dates=["ts", "arrival_ts"]))
        cut = pd.Timestamp(meta["test"]["from"])
        te = s[s.arrival_ts >= cut].copy()  # held-out days only: the model never trained on these
        te["pred"] = model.predict(te[FEATURES])
        te = te.sort_values(["mmsi", "arrival_ts", "ts"])

        arrivals, detail = [], {}
        for i, ((mmsi, arr), g) in enumerate(te.groupby(["mmsi", "arrival_ts"], sort=True)):
            if len(g) < MIN_SNAPSHOTS:
                continue
            aid = f"{int(mmsi)}-{arr:%Y%m%d%H%M}"
            err = np.abs(g.pred - g.hours_left)
            naive_err = np.abs(g.naive_h - g.hours_left)
            eta_ok = g.reported_eta_h.notna()
            arrivals.append({
                "id": aid, "mmsi": int(mmsi), "ship_type": g.ship_type.iloc[0],
                "length_m": _f(g.length.iloc[0], 0), "arrival_time": arr.isoformat(),
                "snapshots": int(len(g)), "first_hours_before": _f(g.hours_left.max(), 1),
                "start_distance_nm": _f(g.dist_nm.iloc[0], 1),
                "model_mae_h": _f(err.mean()), "naive_mae_h": _f(naive_err.mean()),
                "reported_eta_mae_h": _f(np.abs(g.reported_eta_h[eta_ok] - g.hours_left[eta_ok]).mean())
                if eta_ok.any() else None,
            })
            detail[aid] = [{
                "time": t.isoformat(), "actual_h": _f(r.hours_left), "model_h": _f(r.pred),
                "naive_h": _f(r.naive_h), "reported_eta_h": _f(r.reported_eta_h),
                "distance_nm": _f(r.dist_nm, 1), "speed_kn": _f(r.sog, 1), "lat": _f(r.lat, 4), "lon": _f(r.lon, 4),
            } for t, r in zip(g.ts, g.itertuples())]
        arrivals.sort(key=lambda a: (-a["snapshots"], a["id"]))
        _state = {"meta": meta, "arrivals": arrivals, "detail": detail}
        return _state


def list_arrivals(limit: int = 200) -> dict:
    st = _load()
    m = st["meta"]
    return {
        "source": m["source"], "attribution": m["attribution"],
        "test_days_from": m["test"]["from"], "train_until": m["train"]["until"],
        "count": len(st["arrivals"]), "arrivals": st["arrivals"][:limit],
        "metrics": m["metrics"],
    }


def arrival_detail(aid: str) -> dict:
    st = _load()
    rows = st["detail"].get(aid)
    if rows is None:
        raise KeyError(aid)
    summary = next(a for a in st["arrivals"] if a["id"] == aid)
    return {**summary, "points": rows,
            "note": "Every point is a moment before the ship really stopped at its berth. 'actual_h' is the true "
                    "time that was left; the model only saw information available at that moment."}

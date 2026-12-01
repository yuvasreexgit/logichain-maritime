"""Train the vessel delay / ETA model.

Usage (from backend/):   .venv\\Scripts\\python -m ml.train_eta
Outputs: ml/models/eta_xgb.json  +  ml/models/eta_meta.json
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import xgboost as xgb
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

from app.config import DATA_DIR, MODEL_DIR
from ml.synth import FEATURE_LABELS, FEATURES, generate_voyages


def train(n: int = 24000, verbose: bool = True) -> dict:
    df = generate_voyages(n)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(DATA_DIR / "voyages_synthetic.csv", index=False)
    X, y = df[FEATURES], df["delay_h"]
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=42)
    model = xgb.XGBRegressor(
        n_estimators=600, max_depth=6, learning_rate=0.05, subsample=0.85, colsample_bytree=0.85,
        min_child_weight=3, reg_lambda=1.0, objective="reg:squarederror",
        random_state=42, n_jobs=-1,
    )
    model.fit(X_tr, y_tr, eval_set=[(X_te, y_te)], verbose=False)
    pred = model.predict(X_te)
    baseline = np.full_like(y_te, y_tr.mean(), dtype=float)
    metrics = {
        "mae_h": round(float(mean_absolute_error(y_te, pred)), 2),
        "rmse_h": round(float(np.sqrt(mean_squared_error(y_te, pred))), 2),
        "r2": round(float(r2_score(y_te, pred)), 3),
        "baseline_mae_h": round(float(mean_absolute_error(y_te, baseline)), 2),
        "within_6h_pct": round(float(np.mean(np.abs(y_te - pred) <= 6) * 100), 1),
    }
    gain = model.get_booster().get_score(importance_type="gain")
    total = sum(gain.values()) or 1
    importance = sorted(
        ({"feature": f, "label": FEATURE_LABELS[f], "importance": round(gain.get(f, 0) / total, 4)} for f in FEATURES),
        key=lambda x: -x["importance"],
    )
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    model.save_model(MODEL_DIR / "eta_xgb.json")
    meta = {
        "model": "XGBoost Regressor", "trained_on": int(len(X_tr)), "test_size": int(len(X_te)),
        "features": FEATURES, "metrics": metrics, "feature_importance": importance,
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }
    (MODEL_DIR / "eta_meta.json").write_text(json.dumps(meta, indent=2))
    meta = calibrate_intervals(df=df, verbose=verbose)
    if verbose:
        print(json.dumps(metrics, indent=2))
    return meta


# --------------------------------------------------------------------------- prediction intervals
RISK_BANDS = [("low", None, 20.0), ("medium", 20.0, 40.0), ("high", 40.0, None)]  # same cut-offs as risk_level()
INTERVAL_LEVELS = (0.8, 0.9)


def _band_mask(pred, lo, hi):
    m = np.ones(len(pred), dtype=bool)
    if lo is not None:
        m &= pred >= lo
    if hi is not None:
        m &= pred < hi
    return m


def _conformal_q(residuals: np.ndarray, level: float) -> float:
    """Split-conformal quantile: the ceil((n+1)*level)/n empirical quantile of |y - y_hat|."""
    n = len(residuals)
    return float(np.quantile(residuals, min(1.0, np.ceil((n + 1) * level) / n)))


def calibrate_intervals(n_cal: int = 6000, cal_seed: int = 2027, df=None, verbose: bool = True) -> dict:
    """Split conformal prediction intervals for the trained model (the model itself is NOT changed).

    Calibration set: a fresh, independent draw from the synthetic generator (different seed), never seen in
    training. Absolute residuals are taken per predicted-risk band (Mondrian conformal), giving a band-specific
    half-width q so that  [y_hat - q, y_hat + q]  covers ~level of outcomes. Empirical coverage is then measured
    on the original 20 % test split. Results are merged into eta_meta.json.
    """
    booster = xgb.Booster()
    booster.load_model(MODEL_DIR / "eta_xgb.json")
    if df is None:
        df = generate_voyages(24000)
    _, X_te, _, y_te = train_test_split(df[FEATURES], df["delay_h"], test_size=0.2, random_state=42)
    cal = generate_voyages(n_cal, seed=cal_seed)
    p_cal = booster.predict(xgb.DMatrix(cal[FEATURES]))
    r_cal = np.abs(cal["delay_h"].to_numpy() - p_cal)
    p_te = booster.predict(xgb.DMatrix(X_te))
    r_te = np.abs(y_te.to_numpy() - p_te)

    levels = {}
    for level in INTERVAL_LEVELS:
        key = str(int(level * 100))
        q_global = _conformal_q(r_cal, level)
        bands, covered = {}, np.zeros(len(p_te), dtype=bool)
        for name, lo, hi in RISK_BANDS:
            m = _band_mask(p_cal, lo, hi)
            q = _conformal_q(r_cal[m], level) if m.sum() >= 100 else q_global
            mt = _band_mask(p_te, lo, hi)
            covered[mt] = r_te[mt] <= q
            bands[name] = {"half_width_h": round(q, 2), "n_cal": int(m.sum()),
                           "coverage_pct": round(float(covered[mt].mean() * 100), 1) if mt.any() else None}
        levels[key] = {"half_width_h": round(q_global, 2), "bands": bands,
                       "coverage_pct": round(float(covered.mean() * 100), 1),
                       "avg_width_h": round(float(np.mean([2 * bands[_band_name(p)]["half_width_h"] for p in p_te])), 2)}
    intervals = {"method": "split conformal (absolute residuals, per risk band)", "calibration_size": int(n_cal),
                 "calibration_seed": cal_seed, "default_level": 80, "levels": levels}
    meta_path = MODEL_DIR / "eta_meta.json"
    meta = json.loads(meta_path.read_text())
    meta["intervals"] = intervals
    meta_path.write_text(json.dumps(meta, indent=2))
    if verbose:
        print(json.dumps(intervals, indent=2))
    return meta


def _band_name(pred: float) -> str:
    return "high" if pred >= 40 else "medium" if pred >= 20 else "low"


if __name__ == "__main__":
    import sys
    if sys.argv[1:] == ["calibrate"]:
        calibrate_intervals()
    else:
        train()

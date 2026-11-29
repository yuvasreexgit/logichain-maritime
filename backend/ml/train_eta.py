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
    if verbose:
        print(json.dumps(metrics, indent=2))
    return meta


if __name__ == "__main__":
    train()

"""Real-data validation: ETA prediction on real AIS ship-tracking data.

Source: Danish Maritime Authority historical AIS data (http://aisdata.ais.dk/), daily files
aisdk-YYYY-MM-DD.zip. Each row is one AIS position report broadcast by a real vessel.

Pipeline
1. extract  - stream each daily zip (no unzip to disk), keep Class A cargo ships and tankers, thin to one
              report per vessel per 5 minutes, and save a compact per-day table (ml/data/ais_real/).
2. build    - per vessel, detect real arrivals (vessel was under way, then stopped / moored for >= 1 h),
              and create prediction snapshots before each arrival (every 30 min, 1-36 h before arrival).
              Each snapshot holds what was knowable at that moment: position, speed history, ship size,
              the ETA the crew themselves broadcast, and the straight-line distance to the berth.
              Target = actual hours until arrival.
3. train    - XGBoost on the earlier days, tested on the later days (time split, unseen days), compared with
              two baselines: (a) the ETA the ship itself reported in AIS, (b) distance / current speed.

Run:  python -m ml.ais_real extract | build | train | all
Data attribution: "Contains AIS data from the Danish Maritime Authority".
"""
from __future__ import annotations

import json
import math
import sys
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "ais_raw"
OUT = ROOT / "data" / "ais_real"
MODELS = ROOT / "models"
SNAPSHOTS = ROOT / "data" / "ais_snapshots.csv.gz"

KEEP_TYPES = {"Cargo", "Tanker"}
COLS = ["# Timestamp", "Type of mobile", "MMSI", "Latitude", "Longitude", "Navigational status", "SOG", "COG",
        "Ship type", "Length", "Width", "Draught", "Destination", "ETA"]
TS_FMT = "%d/%m/%Y %H:%M:%S"


# --------------------------------------------------------------------------- 1. extract
def extract_day(zpath: Path) -> pd.DataFrame:
    parts = []
    with zipfile.ZipFile(zpath) as z:
        name = [n for n in z.namelist() if n.endswith(".csv")][0]
        with z.open(name) as fh:
            for chunk in pd.read_csv(fh, usecols=lambda c: c in COLS, chunksize=1_000_000, dtype=str,
                                     on_bad_lines="skip"):
                chunk = chunk[(chunk["Type of mobile"] == "Class A") & chunk["Ship type"].isin(KEEP_TYPES)]
                if chunk.empty:
                    continue
                df = pd.DataFrame({
                    "ts": pd.to_datetime(chunk["# Timestamp"], format=TS_FMT, errors="coerce"),
                    "mmsi": pd.to_numeric(chunk["MMSI"], errors="coerce"),
                    "lat": pd.to_numeric(chunk["Latitude"], errors="coerce"),
                    "lon": pd.to_numeric(chunk["Longitude"], errors="coerce"),
                    "status": chunk["Navigational status"],
                    "sog": pd.to_numeric(chunk["SOG"], errors="coerce"),
                    "cog": pd.to_numeric(chunk["COG"], errors="coerce"),
                    "ship_type": chunk["Ship type"],
                    "length": pd.to_numeric(chunk["Length"], errors="coerce"),
                    "width": pd.to_numeric(chunk["Width"], errors="coerce"),
                    "draught": pd.to_numeric(chunk["Draught"], errors="coerce"),
                    "destination": chunk["Destination"],
                    "eta": pd.to_datetime(chunk["ETA"], format=TS_FMT, errors="coerce"),
                })
                df = df.dropna(subset=["ts", "mmsi", "lat", "lon", "sog"])
                df = df[(df.lat.between(50, 65)) & (df.lon.between(-5, 25)) & (df.sog < 40)]
                df["slot"] = df.ts.dt.floor("5min")
                parts.append(df.sort_values("ts").drop_duplicates(["mmsi", "slot"], keep="last"))
    day = pd.concat(parts).sort_values("ts").drop_duplicates(["mmsi", "slot"], keep="last")
    return day.drop(columns="slot")


def extract():
    OUT.mkdir(parents=True, exist_ok=True)
    for z in sorted(RAW.glob("aisdk-*.zip")):
        target = OUT / (z.stem + ".csv.gz")
        if target.exists():
            print("skip", target.name)
            continue
        df = extract_day(z)
        df.to_csv(target, index=False)
        print(f"{z.name}: {len(df):,} reports, {df.mmsi.nunique():,} vessels -> {target.name}")


# --------------------------------------------------------------------------- 2. build snapshots
def haversine_nm(lat1, lon1, lat2, lon2):
    r = 3440.065
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dp, dl = p2 - p1, np.radians(lon2 - lon1)
    a = np.sin(dp / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2
    return 2 * r * np.arcsin(np.sqrt(a))


STOPPED_STATUS = {"Moored", "At anchor"}


def _arrivals(v: pd.DataFrame) -> list[int]:
    """Indices where a vessel that was under way comes to rest for >= 1 h (a real arrival)."""
    ts = v.ts.values
    still = ((v.sog < 0.5) | v.status.isin({"Moored"})).values
    out, i, n = [], 0, len(v)
    last_moving = None
    while i < n:
        if not still[i]:
            if v.sog.values[i] > 5:
                last_moving = ts[i]
            i += 1
            continue
        j = i
        while j < n and still[j]:
            j += 1
        dur_h = (ts[j - 1] - ts[i]) / np.timedelta64(1, "h")
        if (last_moving is not None and dur_h >= 1.0
                and (ts[i] - last_moving) / np.timedelta64(1, "h") <= 2.0):
            out.append(i)
            last_moving = None
        i = j
    return out


def build():
    files = sorted(OUT.glob("aisdk-*.csv.gz"))
    df = pd.concat([pd.read_csv(f, parse_dates=["ts", "eta"]) for f in files]).sort_values(["mmsi", "ts"])
    rows = []
    for mmsi, v in df.groupby("mmsi", sort=False):
        v = v.reset_index(drop=True)
        if len(v) < 20:
            continue
        prev_arrival_idx = 0
        for a in _arrivals(v):
            arr = v.iloc[a]
            leg = v.iloc[prev_arrival_idx:a]
            prev_arrival_idx = a
            leg = leg[leg.sog > 0.5]
            if len(leg) < 12:
                continue
            t_arr = arr.ts
            leg = leg.assign(hours_left=(t_arr - leg.ts).dt.total_seconds() / 3600)
            leg = leg[(leg.hours_left >= 1) & (leg.hours_left <= 36)]
            if leg.empty:
                continue
            # one snapshot every 30 minutes
            snaps = leg.set_index("ts").resample("30min").last().dropna(subset=["lat"])
            hist = v.set_index("ts")
            for t, s in snaps.iterrows():
                past = hist.loc[t - pd.Timedelta(hours=3):t]
                dist = float(haversine_nm(s.lat, s.lon, arr.lat, arr.lon))
                eta_h = (s.eta - t).total_seconds() / 3600 if pd.notna(s.eta) else np.nan
                rows.append({
                    "mmsi": int(mmsi), "ts": t, "arrival_ts": t_arr, "ship_type": s.ship_type,
                    "length": s.length, "width": s.width, "draught": s.draught,
                    "lat": s.lat, "lon": s.lon, "sog": s.sog,
                    "sog_mean_3h": past.sog.mean(), "sog_std_3h": past.sog.std(),
                    "sog_max_3h": past.sog.max(),
                    "cog_change_3h": _cog_change(past.cog.values),
                    "dist_nm": dist,
                    "naive_h": dist / max(s.sog, 0.5),
                    "naive_mean_h": dist / max(past.sog.mean(), 0.5),
                    "reported_eta_h": eta_h,
                    "hour": t.hour, "weekday": t.weekday(),
                    "hours_left": float(s.hours_left),
                })
    snap = pd.DataFrame(rows)
    snap = snap[(snap.dist_nm > 1) & (snap.dist_nm < 600)]
    snap.to_csv(SNAPSHOTS, index=False)
    print(f"{len(snap):,} snapshots from {snap.groupby(['mmsi', 'arrival_ts']).ngroups:,} real arrivals, "
          f"{snap.mmsi.nunique():,} vessels -> {SNAPSHOTS.name}")


def _cog_change(c):
    c = c[~np.isnan(c)]
    if len(c) < 2:
        return 0.0
    d = np.abs(np.diff(c))
    return float(np.minimum(d, 360 - d).sum())


# --------------------------------------------------------------------------- 3. train + evaluate
FEATURES = ["dist_nm", "sog", "sog_mean_3h", "sog_std_3h", "sog_max_3h", "cog_change_3h", "naive_h",
            "naive_mean_h", "length", "width", "draught", "is_tanker", "lat", "lon", "hour", "weekday",
            "reported_eta_h", "has_reported_eta"]


def _prep(s: pd.DataFrame) -> pd.DataFrame:
    s = s.copy()
    s["is_tanker"] = (s.ship_type == "Tanker").astype(int)
    # Crew-entered ETA is often stale or missing; keep it as a feature only when it is plausible.
    ok = s.reported_eta_h.between(0, 240)
    s["has_reported_eta"] = ok.astype(int)
    s.loc[~ok, "reported_eta_h"] = np.nan
    return s


def _metrics(y, p):
    e = np.abs(p - y)
    return {"mae_h": round(float(e.mean()), 2), "median_ae_h": round(float(np.median(e)), 2),
            "rmse_h": round(float(np.sqrt(((p - y) ** 2).mean())), 2),
            "within_1h_pct": round(float((e <= 1).mean() * 100), 1),
            "within_2h_pct": round(float((e <= 2).mean() * 100), 1), "n": int(len(y))}


def train():
    from xgboost import XGBRegressor

    s = _prep(pd.read_csv(SNAPSHOTS, parse_dates=["ts", "arrival_ts"]))
    days = sorted(s.arrival_ts.dt.normalize().unique())
    cut = days[int(len(days) * 0.7)]  # earlier ~70% of days train, later days test
    tr, te = s[s.arrival_ts < cut], s[s.arrival_ts >= cut]
    # The same voyage never appears in both sets; vessels may recur on later days, as in real life.
    model = XGBRegressor(n_estimators=500, max_depth=6, learning_rate=0.04, subsample=0.85,
                         colsample_bytree=0.85, objective="reg:absoluteerror", n_jobs=4)
    model.fit(tr[FEATURES], tr.hours_left)
    p = model.predict(te[FEATURES])

    y = te.hours_left.values
    has_eta = te.has_reported_eta.values == 1
    res = {
        "model": _metrics(y, p),
        "baseline_naive_speed": _metrics(y, te.naive_h.values),
        "model_on_eta_subset": _metrics(y[has_eta], p[has_eta]),
        "baseline_reported_eta": _metrics(y[has_eta], te.reported_eta_h.values[has_eta]),
    }
    # error by horizon (how far ahead the prediction is made)
    bins = [1, 3, 6, 12, 24, 36]
    te = te.assign(pred=p, err=np.abs(p - y), naive_err=np.abs(te.naive_h - y),
                   eta_err=np.abs(te.reported_eta_h - y),
                   horizon=pd.cut(te.hours_left, bins, labels=[f"{a}-{b} h" for a, b in zip(bins, bins[1:])]))
    by_h = te.groupby("horizon", observed=True).agg(model=("err", "mean"), naive=("naive_err", "mean"),
                                                    reported=("eta_err", "mean"), n=("err", "size"))
    imp = dict(zip(FEATURES, model.feature_importances_.round(4).tolist()))
    sample = te.sample(min(400, len(te)), random_state=1)
    meta = {
        "source": "Danish Maritime Authority historical AIS data (aisdata.ais.dk)",
        "attribution": "Contains AIS data from the Danish Maritime Authority",
        "files": sorted(f.name.replace(".csv.gz", ".zip") for f in OUT.glob("aisdk-*.csv.gz")),
        "date_range": [str(s.ts.min()), str(s.arrival_ts.max())],
        "vessel_types": ["Cargo", "Tanker"],
        "n_vessels": int(s.mmsi.nunique()),
        "n_arrivals": int(s.groupby(["mmsi", "arrival_ts"]).ngroups),
        "n_snapshots": int(len(s)),
        "train": {"snapshots": int(len(tr)), "arrivals": int(tr.groupby(["mmsi", "arrival_ts"]).ngroups),
                  "until": str(cut)[:10]},
        "test": {"snapshots": int(len(te)), "arrivals": int(te.groupby(["mmsi", "arrival_ts"]).ngroups),
                 "from": str(cut)[:10]},
        "pct_with_reported_eta": round(float(s.has_reported_eta.mean() * 100), 1),
        "metrics": res,
        "by_horizon": [{"horizon": str(k), "model": round(r.model, 2), "naive": round(r.naive, 2),
                        "reported": None if math.isnan(r.reported) else round(r.reported, 2), "n": int(r.n)}
                       for k, r in by_h.iterrows()],
        "feature_importance": dict(sorted(imp.items(), key=lambda kv: -kv[1])),
        "scatter": [{"actual": round(a, 2), "pred": round(b, 2)} for a, b in zip(sample.hours_left, sample.pred)],
        "method": "Arrival = vessel under way (>5 kn) comes to rest (<0.5 kn or Moored) for >= 1 h. Snapshots every "
                  "30 min, 1-36 h before arrival. Time split: earlier days train, later days test.",
    }
    MODELS.mkdir(exist_ok=True)
    model.save_model(MODELS / "eta_real_xgb.json")
    (MODELS / "eta_real_meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print(json.dumps({k: meta[k] for k in ("n_vessels", "n_arrivals", "n_snapshots", "metrics", "by_horizon")},
                     indent=1))


if __name__ == "__main__":
    step = sys.argv[1] if len(sys.argv) > 1 else "all"
    if step in ("extract", "all"):
        extract()
    if step in ("build", "all"):
        build()
    if step in ("train", "all"):
        train()

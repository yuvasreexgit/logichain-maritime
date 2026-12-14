"""Container demand forecasting per trade lane."""
import os
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def lanes(client):
    r = client.get("/api/forecast/lanes")
    assert r.status_code == 200
    return r.json()


def test_lanes_listed(lanes):
    sim = [ln for ln in lanes if ln["kind"] == "simulated"]
    assert len(sim) >= 5
    for ln in sim:
        assert set(ln) >= {"lane", "origin", "destination", "label", "freq", "source"}
        assert ln["lane"] == f"{ln['origin']}-{ln['destination']}"
        assert "→" in ln["label"] and ln["freq"] == "week"
    assert "CNSHA-NLRTM" in {ln["lane"] for ln in sim}


def test_real_series_listed_first(lanes):
    real = [ln for ln in lanes if ln["kind"] == "real"]
    assert {ln["lane"] for ln in real} >= {"USLAX-TOTAL", "USLGB-TOTAL", "USLAX-EMPTYOUT"}
    assert lanes[0]["kind"] == "real", "real data is the default series"
    for ln in real:
        assert ln["freq"] == "month" and "(real)" in ln["label"] and "Port of" in ln["source"]


# ---------------------------------------------------------------- real port data
def test_real_raw_files_match_published_checksums():
    """The raw CSVs must stay exactly as copied from the port websites (column sums checked at retrieval)."""
    import pandas as pd
    real = BACKEND_DIR / "ml" / "data" / "real"
    la = pd.read_csv(real / "port_la_teu_monthly_raw.csv")
    lb = pd.read_csv(real / "port_lb_teu_monthly_raw.csv")
    assert len(la) == 262 and len(lb) == 362
    assert round(la.total_teu.sum(), 2) == 191312242.55
    assert round(la.loaded_imports.sum(), 2) == 98938419.95
    assert int(lb.total_teu.sum()) == 202563988
    assert int(lb.loaded_imports.sum()) == 101766588


def test_real_cleaning_rules():
    from ml.port_stats import clean
    d = clean()
    la_nov20 = d[(d.port == "USLAX") & (d.month_start == "2020-11-01")].iloc[0]
    assert la_nov20.published_total < 1000 and la_nov20.total_corrected == 1
    assert 880_000 < la_nov20.total_teu < 900_000, "typo total rebuilt from its four parts"
    assert d.total_corrected.sum() == 1
    assert d.parts_mismatch.sum() == 3, "flagged but kept: cannot tell which published number is wrong"
    assert (d.total_teu > 100_000).all()
    assert not d.duplicated(["port", "year", "month"]).any()


def test_real_forecast_monthly(client):
    d = client.get("/api/forecast/demand?lane=USLAX-TOTAL&weeks=6").json()
    assert d["kind"] == "real" and d["unit"] == "TEU/month" and d["freq"] == "month"
    assert len(d["forecast"]) == 6 and len(d["history"]) == 36 and len(d["holdout"]) == 12
    last = date.fromisoformat(d["last_actual"])
    first = date.fromisoformat(d["forecast"][0]["week"])
    assert first.day == 1 and (first.year * 12 + first.month) - (last.year * 12 + last.month) == 1
    for f in d["forecast"]:
        assert f["lower"] <= f["teu"] <= f["upper"] and 400_000 < f["teu"] < 1_600_000
    m = d["metrics"]
    assert 0 < m["mape"] < 0.2 and 0 < m["baseline_mape"] < 0.3 and m["months_of_data"] == 262
    assert "Port of Los Angeles" in d["source"]


def test_real_forecast_horizon_capped(client):
    d = client.get("/api/forecast/demand?lane=USLGB-EMPTYOUT&weeks=26").json()
    assert len(d["forecast"]) == 24


def test_real_empties_endpoint(client):
    r = client.get("/api/inventory/real-empties?months=24")
    assert r.status_code == 200
    ports = {p["port"]: p for p in r.json()["ports"]}
    assert set(ports) == {"USLAX", "USLGB"}
    for p in ports.values():
        assert len(p["monthly"]) == 24
        l12 = p["last12"]
        assert l12["loaded_imports_teu"] > l12["loaded_exports_teu"], "the real imbalance: more full boxes in than out"
        assert 0.5 < l12["empty_share_of_exports"] < 0.95


@pytest.mark.parametrize("weeks", [1, 8, 12])
def test_forecast_length_matches_weeks(client, weeks):
    r = client.get(f"/api/forecast/demand?lane=CNSHA-NLRTM&weeks={weeks}")
    assert r.status_code == 200
    d = r.json()
    assert d["lane"] == "CNSHA-NLRTM" and d["unit"] == "TEU/week"
    assert len(d["forecast"]) == weeks
    assert len(d["history"]) == 52


def test_forecast_bands_and_weeks(client):
    d = client.get("/api/forecast/demand?lane=CNSHA-NLRTM&weeks=12").json()
    last_hist = date.fromisoformat(d["history"][-1]["week"])
    for i, f in enumerate(d["forecast"], start=1):
        assert f["lower"] <= f["teu"] <= f["upper"]
        assert f["teu"] > 0
        assert date.fromisoformat(f["week"]) == last_hist + timedelta(weeks=i)
    widths = [f["upper"] - f["lower"] for f in d["forecast"]]
    assert widths[-1] > widths[0], "uncertainty widens with the horizon"
    hist_mean = sum(h["teu"] for h in d["history"]) / len(d["history"])
    fc_mean = sum(f["teu"] for f in d["forecast"]) / len(d["forecast"])
    assert 0.5 * hist_mean < fc_mean < 1.5 * hist_mean, "forecast on the same scale as history"
    assert isinstance(d["recommendation"], str) and len(d["recommendation"]) > 20


@pytest.mark.slow
def test_mape_reasonable_on_all_lanes(client, lanes):
    for ln in lanes:
        d = client.get(f"/api/forecast/demand?lane={ln['lane']}&weeks=12").json()
        m = d["metrics"]
        assert m["holdout_weeks"] == 12
        assert 0 <= m["mape"] < 0.15, (ln["lane"], m["mape"])


def test_forecast_unknown_lane_and_bounds(client):
    assert client.get("/api/forecast/demand?lane=AAAAA-BBBBB").status_code == 400
    assert client.get("/api/forecast/demand?lane=CNSHA-NLRTM&weeks=0").status_code == 422
    assert client.get("/api/forecast/demand?lane=CNSHA-NLRTM&weeks=27").status_code == 422


def test_forecast_is_cached(client):
    a = client.get("/api/forecast/demand?lane=CNSHA-NLRTM&weeks=12").json()
    b = client.get("/api/forecast/demand?lane=CNSHA-NLRTM&weeks=12").json()
    assert a == b


_SERIES_SNIPPET = (
    "from datetime import date; from ml.synth import lane_series; "
    "print(sum(x['teu'] for x in lane_series('CNSHA','NLRTM',21000,0.02,end=date(2026,1,5))))"
)


@pytest.mark.slow
def test_lane_series_reproducible_across_processes():
    outs = set()
    for seed in ("1", "2"):
        env = {**os.environ, "PYTHONHASHSEED": seed}
        out = subprocess.run([sys.executable, "-c", _SERIES_SNIPPET], cwd=BACKEND_DIR, env=env,
                             capture_output=True, text=True, timeout=60)
        assert out.returncode == 0, out.stderr
        outs.add(out.stdout.strip())
    assert len(outs) == 1, outs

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
    assert len(lanes) >= 5
    for ln in lanes:
        assert set(ln) >= {"lane", "origin", "destination", "label"}
        assert ln["lane"] == f"{ln['origin']}-{ln['destination']}"
        assert "→" in ln["label"]
    assert "CNSHA-NLRTM" in {ln["lane"] for ln in lanes}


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

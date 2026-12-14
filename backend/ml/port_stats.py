"""Real container volumes: Port of Los Angeles + Port of Long Beach monthly TEU statistics.

Sources (official, public):
  - Port of Los Angeles, "Container Statistics" (historical TEU statistics per year, 2005 →)
    https://www.portoflosangeles.org/business/statistics/container-statistics
  - Port of Long Beach, "TEUs Archive: By Month" (1996 →)
    https://polb.com/business/port-statistics/

The raw files in ml/data/real/*_raw.csv are copied exactly as published (checked column sums against
the websites). This module cleans them into one tidy table, ml/data/real/port_teu_monthly.csv.

Cleaning rules (documented, reproducible):
  1. The port's published total is used as `total_teu`, EXCEPT when it is obviously broken (off by more
     than 50% from loaded imports + empty imports + loaded exports + empty exports); then the sum of
     the four parts is used and `total_corrected = 1` (Port of LA Nov 2020 is published as "889.748",
     a typo for ~889,748 TEU). Months where parts and total disagree by more than 1% are flagged
     `parts_mismatch = 1` but keep the official total, because we cannot tell which number is wrong.
  2. Both ports are put on the same columns; the port is identified by its UN/LOCODE
     (USLAX = Los Angeles, USLGB = Long Beach).
  3. Rows are sorted by port and month; a month column (first day of month, ISO date) is added.

Run:  python -m ml.port_stats
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

REAL_DIR = Path(__file__).resolve().parent / "data" / "real"
RAW = {"USLAX": REAL_DIR / "port_la_teu_monthly_raw.csv", "USLGB": REAL_DIR / "port_lb_teu_monthly_raw.csv"}
CLEAN = REAL_DIR / "port_teu_monthly.csv"
PORT_NAMES = {"USLAX": "Los Angeles", "USLGB": "Long Beach"}
SOURCES = {
    "USLAX": "Port of Los Angeles – Container Statistics (portoflosangeles.org)",
    "USLGB": "Port of Long Beach – TEUs Archive by Month (polb.com)",
}
PARTS = ["loaded_imports", "empty_imports", "loaded_exports", "empty_exports"]


def clean() -> pd.DataFrame:
    frames = []
    for port, path in RAW.items():
        raw = pd.read_csv(path)
        df = raw[["year", "month", *PARTS]].copy()
        df["published_total"] = raw["total_teu"]
        parts = df[PARTS].sum(axis=1).round(2)
        gap = (df["published_total"] - parts).abs() / parts
        df["total_corrected"] = (gap > 0.5).astype(int)
        df["parts_mismatch"] = ((gap > 0.01) & (gap <= 0.5)).astype(int)
        df["total_teu"] = df["published_total"].where(df["total_corrected"] == 0, parts)
        df.insert(0, "port", port)
        frames.append(df)
    out = pd.concat(frames, ignore_index=True)
    out["month_start"] = pd.to_datetime(dict(year=out.year, month=out.month, day=1)).dt.date.astype(str)
    out = out.sort_values(["port", "year", "month"]).reset_index(drop=True)
    return out


def build() -> pd.DataFrame:
    df = clean()
    df.to_csv(CLEAN, index=False)
    return df


def load() -> pd.DataFrame:
    """The cleaned table; rebuilt from the raw files if it is missing or older than them."""
    if not CLEAN.exists() or any(p.stat().st_mtime > CLEAN.stat().st_mtime for p in RAW.values()):
        return build()
    return pd.read_csv(CLEAN)


if __name__ == "__main__":
    d = build()
    for port, g in d.groupby("port"):
        print(f"{port}: {len(g)} months {g.month_start.iloc[0]} to {g.month_start.iloc[-1]}, "
              f"corrected totals: {int(g.total_corrected.sum())}, flagged mismatches: {int(g.parts_mismatch.sum())}")
    print(f"saved {CLEAN}")

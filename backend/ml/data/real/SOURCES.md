# Real data sources

## Port container volumes (monthly TEU)

| File | Source | Coverage |
|---|---|---|
| `port_la_teu_monthly_raw.csv` | Port of Los Angeles, *Container Statistics*: https://www.portoflosangeles.org/business/statistics/container-statistics (one page per year, `historical-teu-statistics-YYYY`) | Jan 2005 to Oct 2026 (262 months) |
| `port_lb_teu_monthly_raw.csv` | Port of Long Beach, *TEUs Archive: By Month*: https://polb.com/business/port-statistics/ | Oct 1996 to Nov 2026 (362 months) |

- **Retrieved:** 13 Dec 2026, read from the official pages in a web browser.
- **Raw files** are copied exactly as published. Each column sum was checked against the website (all 624 months match).
- **Cleaned table:** `port_teu_monthly.csv`, built by `python -m ml.port_stats`. The cleaning rules are documented at the top of `ml/port_stats.py`. In short:
  - The official published total is used.
  - Where it's obviously a typo, the total is rebuilt from its four parts. This happened once: Port of LA, November 2020, is published as "889.748".
  - 3 Long Beach months where the parts don't add up to the total are flagged but kept, because we can't tell which number is wrong.
- **Columns:** loaded imports, empty imports, loaded exports, empty exports, total TEU.
- **Note:** the latest month or two are often preliminary and may be revised by the port.

# LogiChain AI — Maritime Edition · REST API Contract

Base URL: `http://localhost:8000/api`  ·  JSON everywhere  ·  Interactive docs at `http://localhost:8000/docs`

Auth: `POST /auth/login` returns a JWT. Send `Authorization: Bearer <token>` on every **write** endpoint
(POST). All GET endpoints are public so the dashboard loads without login.

Demo users (password for all: `logichain123`):

| username   | role      | organisation              |
|------------|-----------|---------------------------|
| admin      | admin     | LogiChain Ops             |
| shipper    | shipper   | Konkan Exports Ltd          |
| carrier    | carrier   | Oceanic Lines             |
| port       | port      | Western Gateway Terminals   |
| consignee  | consignee | Maasvlakte Imports BV      |

Timestamps are ISO-8601 UTC strings. Coordinates are `[lat, lon]`.

---

## Auth
### `POST /auth/login`
Body `{ "username": str, "password": str }` →
`{ "access_token": str, "token_type": "bearer", "user": { "username", "role", "organisation", "wallet" } }`
401 on bad credentials.

### `GET /auth/me` (Bearer) → the `user` object above.

---

## Dashboard
### `GET /dashboard/kpis`
```json
{ "active_vessels": 12, "shipments_in_transit": 18, "avg_predicted_delay_h": 14.2,
  "on_time_rate": 0.78, "co2_tonnes_30d": 41250.5, "ebls_issued": 24,
  "teu_in_transit": 96400, "alerts_open": 5, "chain_mode": "ethereum" }
```

### `GET /alerts` → `[{ "id", "severity": "high"|"medium"|"low", "type": "delay"|"temperature"|"congestion"|"weather", "title", "message", "vessel_id"|null, "shipment_id"|null, "created_at" }]`

---

## Ports & Vessels
### `GET /ports`
`[{ "code": "INNSA", "name": "Nhava Sheva (JNPT)", "country": "India", "lat": 18.95, "lon": 72.95, "congestion_index": 0.42, "avg_wait_h": 18.0 }]`

### `GET /vessels`
Positions are simulated live from the voyage route and current clock (they move between calls).
```json
[{ "id": 1, "imo": "9811000", "name": "MV Ocean Pioneer", "type": "container", "teu_capacity": 14000,
   "lat": 12.3, "lon": 60.1, "speed_kn": 17.5, "heading": 285.0,
   "status": "underway"|"at_port"|"anchored",
   "origin": "INNSA", "destination": "NLRTM", "departed_at": "...", "eta_scheduled": "...",
   "eta_predicted": "...", "predicted_delay_h": 22.4, "delay_risk": "high"|"medium"|"low",
   "progress": 0.43 }]
```

### `GET /vessels/{id}` → vessel object + `"route": [[lat,lon],...]` (full planned path) + `"shipments": [shipment summaries]`

---

## Shipments & eBL (blockchain)
Shipment object:
```json
{ "id": 1, "ebl_number": "LCAI-EBL-2026-0001", "token_id": 1, "container_no": "MSCU1234567",
  "cargo": "Basmati Rice", "cargo_type": "dry"|"reefer"|"hazardous", "weight_t": 22.5, "teu": 1,
  "shipper": "Konkan Exports Ltd", "consignee": "Maasvlakte Imports BV", "current_holder": "Konkan Exports Ltd",
  "vessel_id": 1, "vessel_name": "MV Ocean Pioneer", "origin": "INNSA", "destination": "NLRTM",
  "status": "booked"|"gate_in"|"loaded"|"in_transit"|"transshipment"|"discharged"|"customs_cleared"|"delivered",
  "temp_setpoint_c": null | -18.0, "created_at": "...", "eta_predicted": "...",
  "doc_hash": "0x…", "chain_tx": "0x…" }
```
### `GET /shipments` → `[shipment]`
### `GET /shipments/{id}` → shipment + `"events": [event]` + `"transfers": [transfer]` + `"temperature": [{ "ts", "temp_c" }]` (reefer only, else `[]`)
event: `{ "id", "event_type", "location", "actor", "notes", "timestamp", "data_hash", "tx_hash", "block_number" }`
transfer: `{ "from_holder", "to_holder", "timestamp", "tx_hash", "block_number" }`

### `POST /shipments` (Bearer) — mints an eBL token on-chain
Body `{ "container_no", "cargo", "cargo_type", "weight_t", "teu", "consignee", "vessel_id", "origin", "destination", "temp_setpoint_c"? }`
→ shipment object (shipper = logged-in user's organisation).

### `POST /shipments/{id}/events` (Bearer) — records a custody event on-chain
Body `{ "event_type": str (one of the status values), "location": str, "notes": str? }` → event object. Also updates shipment status.

### `POST /shipments/{id}/transfer` (Bearer) — transfers eBL title (only current holder or admin)
Body `{ "to_holder": str }` → transfer object. 403 if caller is not current holder.

### `GET /shipments/{id}/verify`
Recomputes the document + event hashes from the DB and compares with on-chain records.
`{ "valid": bool, "doc_hash_match": bool, "events_checked": int, "events_valid": int, "mismatches": [str], "chain_mode": str }`

---

## AI · Delay / ETA prediction
### `POST /predict/delay`
Body:
```json
{ "origin": "INNSA", "destination": "NLRTM", "vessel_type": "container", "teu_capacity": 14000,
  "vessel_age_years": 8, "departure_date": "2026-12-05", "speed_kn": 17,
  "weather_severity": 0.4, "origin_congestion": 0.5, "dest_congestion": 0.3, "route_via": "auto"|"suez"|"cape"|"panama" }
```
`weather_severity` / congestion in [0,1]; omitted → filled from port data and season.
→ `{ "predicted_delay_h", "delay_risk", "scheduled_transit_days", "eta_scheduled", "eta_predicted", "distance_nm", "route_via", "contributions": [{ "feature", "label", "impact_h" }] }`

### `GET /predict/model-info`
`{ "model": "XGBoost Regressor", "trained_on": int, "metrics": { "mae_h", "rmse_h", "r2", "baseline_mae_h" }, "feature_importance": [{ "feature", "label", "importance" }], "trained_at" }`

---

## Optimization · Voyage routing
### `POST /routes/optimize`
Body `{ "origin": "INNSA", "destination": "NLRTM", "vessel_type": "container", "teu_capacity": 14000, "speed_kn": 16, "objective": "balanced"|"time"|"cost"|"co2", "avoid": ["suez","panama","red_sea","malacca"] }`
```json
{ "recommended": 0,
  "routes": [{ "name": "Via Suez Canal", "via": ["Bab-el-Mandeb","Suez Canal","Gibraltar"],
     "path": [[lat,lon],...], "distance_nm": 6340, "duration_days": 16.5, "fuel_t": 1120.4,
     "co2_t": 3489.9, "fuel_cost_usd": 672240, "canal_fees_usd": 450000, "total_cost_usd": 1122240,
     "risk_score": 0.35, "score": 0.42 }],
  "speed_tradeoff": [{ "speed_kn", "duration_days", "fuel_t", "co2_t", "total_cost_usd" }] }
```
Routes sorted best-first by `score` (lower is better). `speed_tradeoff` is for the recommended route (slow-steaming analysis).

### `POST /routes/multi-stop` — OR-Tools port rotation (TSP)
Body `{ "ports": ["CNSHA","SGSIN","INNSA","AEJEA","NLRTM"], "start": "CNSHA", "return_to_start": false }`
→ `{ "sequence": ["CNSHA", ...], "legs": [{ "from", "to", "distance_nm", "path" }], "total_distance_nm", "naive_distance_nm", "saving_pct" }`

---

## AI · Container demand forecasting
### `GET /forecast/lanes` → `[{ "lane", "kind": "real"|"simulated", "freq": "month"|"week", "label", "source", ... }]`
Real monthly port series come first (`USLAX-TOTAL`, `USLAX-IMPORTS`, `USLAX-EMPTYOUT`, and the same for `USLGB`). The simulated weekly lanes (e.g. `CNSHA-NLRTM`) follow. For real series, `/forecast/demand?weeks=N` means **N months** (max 24). The response adds `holdout` (the last 12 real months: actual vs predicted), `metrics.baseline_mape` and `source`. Dates are in the `week` field, which holds the first day of the month.

### `GET /inventory/real-empties?months=36`
Real monthly empty and loaded container flows at Los Angeles and Long Beach, plus last-12-month totals and the share of outgoing containers that leave empty. Public; no login needed.

---

## Live data (real, free, no API key; public endpoints)
Providers are cached (ships 30 s, weather 15 min). If a provider fails the last good answer is returned with `"stale": true`;
with nothing cached the endpoint returns **503**. `LIVE_DATA=0` in `backend/.env` switches live data off (503).

### `GET /live/ships?moving_only=true&limit=600&ship_type=Cargo`
Real ships from the Fintraffic Digitraffic AIS feed (Baltic Sea). Positions older than 30 min and speeds above 50 kn are dropped.
```json
{ "live": true, "stale": false, "fetched_at": "…", "data_updated": "2026-12-13T10:34:24Z", "total_fresh": 594, "count": 163,
  "ships": [{ "id": "ais-230628000", "mmsi": 230628000, "imo": 9214379, "name": "FINLANDIA", "ship_type": "Passenger",
              "destination": "EEVAN<>FIHEL", "draught_m": 7.0, "lat": 59.642, "lon": 24.706, "speed_kn": 21.6,
              "heading": 30, "course": 28.4, "nav_status": "Under way using engine", "updated_at": "…", "age_s": 99 }],
  "source": { "name": "…", "url": "https://www.digitraffic.fi/en/marine-traffic/", "licence": "CC BY 4.0 …", "coverage": "…" } }
```

### `GET /live/sea-state?lat=60.1&lon=24.9`
Live conditions from Open-Meteo, snapped to a 0.25° grid: `wave_height_m`, `wave_period_s`, `wave_direction_deg`, `swell_height_m`,
`current_kn`, `current_direction_deg` (towards), `wind_kn`, `wind_direction_deg` (from), `sea_condition` (WMO scale), `time`, `source`.
Values are `null` over land.

### `POST /live/route-weather`
Body: `{ "path": [[lat, lon], …] }` **or** `{ "origin": "CNSHA", "destination": "NLRTM" }`, plus `speed_kn` (5–30, default 16) and `samples` (4–40, default 16).
Returns `distance_nm`, `calm_water_hours`, `weather_adjusted_hours`, `weather_delay_h` (negative = faster), `max_wave_m`, `mean_wave_m`,
`max_wind_kn`, `worst_sea`, `risk` (`low` < 4 m ≤ `medium` < 6 m ≤ `high`), `points` (per sample: sea state, `bearing`, `speed_loss_pct`,
`current_along_kn`, `speed_over_ground_kn`, `fraction`), `method`, `source`.

---

### (legacy shape) `GET /forecast/lanes` simulated entry: `{ "lane": "CNSHA-NLRTM", "origin", "destination", "label": "Shanghai → Rotterdam" }`
### `GET /forecast/demand?lane=CNSHA-NLRTM&weeks=12`
```json
{ "lane": "CNSHA-NLRTM", "unit": "TEU/week",
  "history": [{ "week": "2026-06-01", "teu": 18234 }],
  "forecast": [{ "week": "2026-12-07", "teu": 19102, "lower": 17800, "upper": 20400 }],
  "metrics": { "mape": 0.061, "model": "XGBoost (lag + seasonality)" },
  "recommendation": "Expected peak … consider adding 1 extra sailing" }
```

---

## Blockchain
### `GET /blockchain/status`
`{ "mode": "ethereum"|"simulated", "network": "Hardhat Local (31337)"|"LogiChain Simulated Ledger", "contract_address": str|null, "block_number": int, "tx_count": int, "connected": bool }`
### `GET /blockchain/ledger?limit=50`
`[{ "tx_hash", "block_number", "action": "MINT"|"EVENT"|"TRANSFER", "ebl_number", "actor", "summary", "timestamp" }]`

---

## Inventory · Container equipment & empty repositioning
All inventory endpoints require `Authorization: Bearer <token>` (GET included). Quantities are **TEU**.
Equipment types: `20DC` (20' dry), `40HC` (40' high cube), `40RF` (40' reefer). Stock is seeded
deterministically on first use. Model details are in the docstring of `backend/app/services/inventory.py`.

Per port & type: weekly **demand** `d` (empties needed to stuff exports = per-port baseline + 4 % carrier
share of the forecast trade lanes where the port is origin), weekly **supply** `s` (import laden boxes
devanned into empties), lead time `L` (weeks), and

| level | formula |
|---|---|
| safety stock | `SS = 1.65 · sqrt((0.20·d)² + (0.15·s)²) · sqrt(L)` (95 % service) |
| reorder point | `ROP = SS + max(d − s, 0) · L` |
| target (order-up-to) | `S = SS + max(d, max(d − s, 0) · (L + 1))` |
| max level | `MAX = S + 2·d` |

Status: `shortage` (on hand < SS) · `low` (< ROP) · `surplus` (> MAX now and still > MAX after 4 weeks of net flow) · `healthy`.

### `GET /inventory?equipment_type=40HC` (Bearer)
`equipment_type` optional — omitted → each port row aggregates all three types (status = worst type shortage/low, else surplus/healthy on the totals).
```json
{ "equipment_type": "40HC", "equipment_types": ["20DC","40HC","40RF"], "labels": { "40HC": "40' High Cube" },
  "unit": "TEU", "service_level": 0.95, "z": 1.65,
  "kpis": { "total_empties_teu": 21930, "ports_total": 21, "ports_shortage": 1, "ports_low": 5,
            "ports_healthy": 9, "ports_surplus": 6, "weekly_deficit_teu": 2982, "weekly_surplus_teu": 4282,
            "stock_below_target_teu": 4770, "stock_above_max_teu": 1806 },
  "ports": [{ "port_code": "CNSHA", "name": "Shanghai", "country": "China", "lat": 31.23, "lon": 121.8,
              "on_hand": 1385, "weekly_demand": 1884, "weekly_supply": 546, "net_weekly": -1338,
              "safety_stock": 636, "reorder_point": 1975, "target_level": 3313, "max_level": 7081,
              "days_of_cover": 5.1, "status": "low", "role": "export-heavy"|"import-heavy"|"balanced",
              "by_type": { "20DC": { "on_hand", "safety_stock", "status", "days_of_cover" }, "40HC": {…}, "40RF": {…} },
              "updated_at": "…" }] }
```
Rows are sorted most-critical first. 422 on an unknown `equipment_type`.

### `GET /inventory/{port_code}` (Bearer)
```json
{ "port_code": "CNSHA", "name": "Shanghai", "country": "China", "lat": 31.23, "lon": 121.8,
  "lanes": ["CNSHA-NLRTM","CNSHA-USLAX","CNSHA-BRSSZ"], "forecast_driven": true,
  "types": { "40HC": { "label": "40' High Cube", "on_hand": 1385, "weekly_demand": 1884, "weekly_supply": 546,
      "net_weekly": -1338, "lead_time_weeks": 1.0, "sigma_weekly": 385, "safety_stock": 636,
      "reorder_point": 1975, "target_level": 3313, "max_level": 7081, "days_of_cover": 5.1, "status": "low",
      "lease_cost_per_teu": 260, "breaches_safety_week": "2026-11-30",
      "projection": [{ "week": "2026-11-23", "projected": 1385, "safety_stock": 636, "reorder_point": 1975,
                       "target_level": 3313, "demand": null, "supply": null },
                     { "week": "2026-11-30", "projected": 75, "demand": 1856, "supply": 546, … }] },
      "20DC": {…}, "40RF": {…} },
  "recent_moves": [move] }
```
`projection` = 13 points (now + 12 weeks): on hand + cumulative net flow with **no** repositioning (negative = shortfall).
Lane-origin demand follows the XGBoost lane forecast (`forecast_driven: true`) once the forecasts are cached,
otherwise it is flat. 404 on an unknown port.

### `POST /inventory/reposition` (Bearer) — OR-Tools min-cost repositioning plan (read-only)
Body `{ "equipment_type": "40HC", "horizon_weeks": 4 (1–12), "allow_leasing": true }`

Supply nodes: ports whose projected stock at the horizon exceeds target (ship at most `on_hand − 1.05·SS`).
Demand nodes: `max(target − projected_at_horizon, SS − on_hand)`. Transportation LP (GLOP); cost per TEU =
sea distance × $0.018/TEU-nm + 2 lifts × $60. Leasing = dummy supply at $200 (20DC) / $260 (40HC) / $350 (40RF)
per TEU. Surplus left in place pays depot storage ($1.5/TEU/day dry, $2.5 reefer) over the horizon. CO₂ =
0.06 kg/TEU-nm (≈ 32 g/TEU-km). Baseline = greedy nearest-surplus fill (worst deficit first), leasing only when
no surplus is left. Without leasing, any shortfall is reported in `unmet_teu`.
```json
{ "equipment_type": "40HC", "horizon_weeks": 4, "allow_leasing": true,
  "solver": "OR-Tools GLOP (min-cost transportation LP)", "solver_status": "optimal",
  "total_supply_teu": 11639, "total_demand_teu": 16291, "unmet_teu": 0,
  "moves": [{ "from": "USLAX", "from_name": "Los Angeles", "to": "KRPUS", "to_name": "Busan", "qty_teu": 1396,
              "distance_nm": 5307.4, "cost_per_teu": 215.53, "cost_usd": 300880, "co2_t": 444.56,
              "transit_days": 13.8, "mode": "ship"|"lease", "path": [[lat,lon],…] | null }],
  "total_cost_usd": 4155111, "shipping_cost_usd": 1350000, "leasing_cost_usd": 2580240, "storage_cost_usd": 224871,
  "teu_idle": 5272, "total_co2_t": 1964.7, "teu_shipped": 6367, "teu_leased": 9924, "teu_nm": 32745000,
  "baseline": { "method": "Greedy nearest-surplus …", "moves": 21, "total_cost_usd": 4428611, "total_co2_t": 6074.7, … },
  "all_leasing_cost_usd": 4724498, "savings_usd": 273500, "savings_pct": 6.18, "co2_savings_t": 4110.0,
  "nodes": [{ "port_code", "name", "lat", "lon", "role": "supply"|"demand", "available_teu", "required_teu",
              "shipped_out_teu", "received_teu", "on_hand", "projected_teu", "target_level", "safety_stock", "status" }],
  "assumptions": { "slot_cost_usd_per_teu_nm": 0.018, "handling_usd_per_lift": 60, "lifts_per_move": 2,
                   "lease_cost_usd_per_teu": 260, "storage_usd_per_teu_day": 1.5, "co2_kg_per_teu_nm": 0.06, … } }
```

### `POST /inventory/reposition/execute` (Bearer, roles admin · carrier)
Same body as above. The plan is **recomputed server-side** against current stock (so a stale or edited plan
cannot be applied), every move is applied to stock (source −qty, destination +qty; leases only add) and
recorded as an executed `EquipmentMove`. Moves are booked as arrived immediately (simplification).
→ `{ "plan_id": "REPO-20261129-C83AAB", "executed_moves": 16, "equipment_type": "40HC", "total_cost_usd", "total_co2_t",
"teu_shipped", "teu_leased", "savings_pct", "stock_changes": [{ "port_code", "before", "after" }], "executed_by", "executed_at" }`
403 for other roles.

### `GET /inventory/moves?limit=50` (Bearer) — recent executed moves, newest first
move: `{ "id", "plan_id", "from": "USLAX"|"LEASE", "from_name", "to", "to_name", "equipment_type", "qty_teu", "distance_nm", "cost_usd", "co2_t", "status": "executed", "created_by", "created_at" }`

## Public tracking
### `GET /track/{ebl_number}` (public, no auth; case-insensitive)
Only non-sensitive fields (no weight, cargo description, parties' addresses, hashes or IDs). 404 if unknown.
```json
{ "ebl_number": "LCAI-EBL-2026-0001", "status": "in_transit", "cargo_type": "dry",
  "origin": { "code": "INNSA", "name": "Nhava Sheva", "lat": 18.95, "lon": 72.95 },
  "destination": { "code": "NLRTM", "name": "Rotterdam", "lat": 51.95, "lon": 4.05 },
  "vessel_name": "Konkan Star",
  "voyage": { "progress": 0.42, "vessel_status": "underway", "position": { "lat": 12.1, "lon": 45.3 },
              "eta": "2026-12-14T06:00:00Z", "eta_scheduled": "2026-12-13T18:00:00Z" },
  "current_holder": "Konkan Exports Ltd",
  "timeline": [{ "event_type": "loaded", "location": "Nhava Sheva", "timestamp": "…Z", "block_number": 41, "tx_short": "0x1a2b3c4d…9f8e7d" }],
  "verification": { "valid": true, "events_checked": 3, "events_valid": 3, "chain_mode": "simulated" } }
```
`voyage.position`/`eta` are `null` when the vessel is not currently sailing the shipment's leg.

## Bill of Lading documents (PDF)
The Keccak-256 of the file bytes is anchored on-chain as a custody event `event_type: "document_uploaded"`
whose `notes` contain `file_hash=0x…` (so the file hash is inside the event's data hash). On Ethereum the event
is sent to `recordEvent` with the shipment's **current** status code (0–7), so the on-chain lifecycle status is
unchanged and the contract needs no change. The shipment `status` is not changed either.

### `POST /shipments/{id}/document` (Bearer; admin, the shipper organisation or the current holder) — multipart field `file`
PDF only (`application/pdf` content type **and** `%PDF` magic bytes → else 415), max 10 MB (413). 403 for other parties,
400 once delivered. Stored at `backend/uploads/<ebl>/<sha>.pdf`. Each upload is a new version.
→ `{ "id": 1, "shipment_id": 7, "version": 1, "filename": "bl-signed.pdf", "size": 48213, "file_hash": "0x…", "uploaded_by": "Konkan Exports Ltd", "uploaded_at": "…Z", "event_id": 31, "tx_hash": "0x…", "block_number": 52 }`

### `GET /shipments/{id}/documents` (Bearer) → list of the above, newest first
### `GET /shipments/{id}/documents/{doc_id}/download` (Bearer) → `application/pdf`
### `GET /shipments/{id}/documents/{doc_id}/verify` (Bearer)
Re-hashes the stored file and compares it with the recorded and anchored hash (and checks the anchoring event is on the chain).
→ `{ "valid": true, "file_hash": "0x…", "recorded_hash": "0x…", "anchored_hash": "0x…", "anchored_on_chain": true, "file_present": true, "tx_hash": "0x…", "block_number": 52 }`
### `POST /shipments/{id}/documents/check` (Bearer) — multipart `file`, not stored
→ `{ "authentic": true, "file_hash": "0x…", "matched_version": 1, "document_id": 1, "tx_hash": "0x…", "block_number": 52 }`
(`authentic: false` and nulls when the file matches no anchored version, i.e. altered.)

## Insights: prediction intervals, reports, notifications

### Prediction intervals (additive fields on `POST /predict/delay`)
The response also carries an 80 % split-conformal prediction interval:
```json
{ "predicted_delay_h": 57.1, "delay_risk": "high",
  "interval_low_h": 46.1, "interval_high_h": 68.0, "interval_level": 80,
  "eta_interval_low": "2026-02-13T14:41:58+00:00", "eta_interval_high": "2026-02-14T12:35:58+00:00" }
```
Method: absolute residuals |y − ŷ| of the trained model on 6,000 fresh calibration voyages (synthetic generator,
seed 2027, never used in training); the ⌈(n+1)·0.8⌉/n quantile is taken per predicted risk band (low/medium/high)
→ interval = ŷ ± q. Stored in `eta_meta.json → intervals` (80 % and 90 %); recompute without retraining with
`python -m ml.train_eta calibrate`.

`GET /predict/model-info` gains `intervals` (full calibration table), `interval_level` (80),
`interval_coverage_pct` (empirical coverage on the 20 % test split, 79.5) and `interval_avg_width_h` (18.25).

### `GET /reports/summary?days=30` (Bearer; `days` 1–365)
```json
{ "period_days": 30, "from": "…", "to": "…",
  "shipments": { "total": 24, "created_in_period": 24, "by_status": { "in_transit": 24 } },
  "fleet": { "total_vessels": 14, "active_vessels": 14, "avg_predicted_delay_h": 20.0, "on_time_pct": 71.4,
             "fuel_t": 29911.7, "co2_t": 93144.9, "fuel_t_per_day": 997.1, "note": "…" },
  "alerts": { "total": 10, "by_type": { "delay": 6, "temperature": 2, "congestion": 2 }, "by_severity": { "high": 3, "medium": 7 } },
  "inventory": { "moves_executed": 0, "teu_moved": 0, "cost_usd": 0, "co2_t": 0 },
  "blockchain": { "mode": "simulated", "tx_total": 107, "tx_in_period": 107, "by_action": { "MINT": 24, "EVENT": 72, "TRANSFER": 11 } },
  "top_delayed_vessels": [ { "id": 2, "name": "MV Coral Navigator", "origin": "Rotterdam", "destination": "Shanghai",
                             "predicted_delay_h": 42.3, "delay_risk": "high", "eta_predicted": "2026-12-23T13:37:21Z" } ] }
```
Fleet fuel/CO₂ = current daily burn of vessels underway × days (estimate). Inventory counts executed moves created in the period.

### `GET /notifications?limit=30` (Bearer; `limit` 1–200)
Current alerts (same rules as `GET /alerts`) merged with the latest ledger transactions, newest first (severity as tie-break).
Alerts without a timestamp (port congestion) are stamped with the current time.
```json
[ { "id": "alert:port-CNSHA", "kind": "alert_congestion", "severity": "medium", "title": "Congestion at Shanghai",
    "body": "Congestion index 0.70, average berth wait 34 h.", "at": "2026-12-01T18:17:58+00:00", "link": "/fleet" },
  { "id": "tx:0xe9a4…", "kind": "custody_event", "severity": "info", "title": "Custody event: LCAI-EBL-2026-0024",
    "body": "in_transit @ Nhava Sheva (JNPT) — by Oceanic Lines", "at": "2026-12-01T18:17:55Z", "link": "/shipments/24",
    "ebl_number": "LCAI-EBL-2026-0024", "tx_hash": "0xe9a4…" } ]
```
`kind`: `alert_delay | alert_weather | alert_congestion | alert_temperature | ebl_minted | custody_event | title_transfer`.
`severity`: `high | medium | info`. `id` is stable across polls (alert id / tx hash), so clients can keep read state.

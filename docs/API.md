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
### `GET /forecast/lanes` → `[{ "lane": "CNSHA-NLRTM", "origin", "destination", "label": "Shanghai → Rotterdam" }]`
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

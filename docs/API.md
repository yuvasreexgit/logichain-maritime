# LogiChain AI — Maritime Edition · REST API Contract

Base URL: `http://localhost:8000/api`  ·  JSON everywhere  ·  Interactive docs at `http://localhost:8000/docs`

Auth: `POST /auth/login` returns a JWT. Send `Authorization: Bearer <token>` on every **write** endpoint
(POST). All GET endpoints are public so the dashboard loads without login.

Demo users (password for all: `logichain123`):

| username   | role      | organisation              |
|------------|-----------|---------------------------|
| admin      | admin     | LogiChain Ops             |
| shipper    | shipper   | Tata Exports Ltd          |
| carrier    | carrier   | Oceanic Lines             |
| port       | port      | JNPT Terminal Authority   |
| consignee  | consignee | Rotterdam Imports BV      |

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
  "shipper": "Tata Exports Ltd", "consignee": "Rotterdam Imports BV", "current_holder": "Tata Exports Ltd",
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

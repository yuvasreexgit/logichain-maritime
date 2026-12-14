# Viva cheat sheet: LogiChain AI (read this 3 times before the presentation)

## 1. The 60-second pitch (say it out loud)
> "Ocean shipping carries most world trade, but arrival times are unreliable, the Bill of Lading is still largely paper,
> and empty containers pile up in the wrong ports. LogiChain AI is a web platform with four parts:
> **(1)** an XGBoost model that predicts when a ship will really arrive, trained and tested on **real AIS ship-tracking data**;
> **(2)** a route optimizer that compares Suez, Cape and Panama on time, fuel, CO₂, cost and risk, with **live weather**;
> **(3)** demand forecasting on **real Port of Los Angeles and Long Beach volumes**, plus an optimizer for empty containers;
> **(4)** an **Ethereum smart contract** that issues the Bill of Lading as a token, so any change to a shipment record is detected.
> It's built with React, FastAPI and Solidity, and covered by 254 backend tests and 7 smart-contract tests."

## 2. Real vs simulated: know this cold

| REAL data | SIMULATED data (say so openly) |
|---|---|
| Danish Maritime Authority AIS, Feb 2025 (ETA model) | Ocean-voyage delay training data (`ml/synth.py`) |
| Live ships: Digitraffic AIS (Finland, Baltic) | The 14-vessel fleet on the dashboard |
| Live waves/wind/currents: Open-Meteo | Weekly trade-lane demand (7 lanes) |
| Port of LA + Long Beach monthly TEU (forecast, empties) | Container stock levels in Inventory |
| Real sea routes (searoute network), real port coordinates | Organisation names, shipments (demo seed) |

## 3. The numbers you must remember

| What | Number |
|---|---|
| Real ETA model: typical (median) error | **58 min**; MAE 2.17 h vs 4.01 h distance ÷ speed |
| Real data size | 483 ships, 775 arrivals, 20,370 snapshots; train ≤13 Feb, test 14–16 Feb 2025 |
| Replay | 285 real test arrivals; per-arrival model 1.99 h vs 3.53 h |
| Scenario model (simulated) | MAE 7.36 h vs 14.63 h baseline, R² 0.54; 80% range covers 79.5% |
| Forecast, LA total TEU | MAPE 7.4% vs 10.0% "same month last year" |
| Forecast honesty | Beats the baseline on **4 of 6** real series; loses slightly on loaded imports (10.9 vs 10.4%) |
| Empties | 72–77% of containers leaving LA/Long Beach go out empty |
| Tests | 254 backend (pytest) + 7 contract (Hardhat) |
| API | about 47 endpoints, Swagger at `localhost:8000/docs` |

## 4. How one request travels (the backend in one picture)
Browser (React page) → `api.js` adds the login token → **Vite** passes `/api/...` to port 8000 → **FastAPI router** (`app/routers/*.py`) checks login and role, and **Pydantic** checks the JSON → **service** (`app/services/*.py`) does the work (ML model, optimizer, database, blockchain) → **SQLAlchemy** reads/writes **SQLite** → **web3.py** sends a transaction to the **Hardhat** node (port 8545) → JSON back to the page.

## 5. Each module in two lines

- **Login:** bcrypt hashes passwords; JWT token signed by the server; roles shipper/carrier/port/consignee/admin; Google sign-in verified server-side.
- **eBL + blockchain:**
  - creating a shipment computes a Keccak-256 hash of the canonical JSON and calls `issue()`;
  - every custody event goes through `recordEvent()`;
  - title moves with `transferTitle()` (holder only, never to 0x0);
  - Verify recomputes the hash and compares it with the chain.
- **Real ETA model:** XGBoost with an MAE objective, 18 features (distance, speed history, course changes, ship size, crew ETA); time-based split; compared with 2 baselines.
- **Scenario model:** XGBoost, 18 features, SHAP contributions (`pred_contribs`), split-conformal 80% ranges, live route weather.
- **Routes:**
  - searoute finds the sea path, blocking passages to get alternatives;
  - fuel follows the cubic speed law;
  - CO₂ = fuel × 3.114;
  - routes are scored by weighted normalised criteria;
  - OR-Tools TSP plans multi-port rotations.
- **Forecast:** XGBoost on lag features (scale-free for real data), recursive forecast, MAPE on a hidden last 12 months vs a naive baseline.
- **Inventory:** safety stock = 1.65 × σ × √lead time (95% service); repositioning as a min-cost transportation LP (OR-Tools GLOP) vs greedy.
- **Live data:** Digitraffic AIS (filters stale fixes and > 50 kn aircraft), Open-Meteo marine (snapped to a 0.25° grid, cached 15 min).

## 6. Hard questions and honest answers

| Question | Answer |
|---|---|
| "Your AI learns from fake data?" | "The ocean model is a scenario tool on simulated data, and it's labelled that way. My accuracy claim comes from the separate model on **real** AIS data, tested on unseen days: 58-minute median error, half of distance ÷ speed." |
| "Only one week, only Denmark?" | "Yes, that's a limitation. The pipeline is ready for more days and other regions (NOAA, more DMA weeks); more data means more seasons." |
| "Is your blockchain decentralised?" | "Not yet. It's one Hardhat node and the server signs for every organisation. In production each party would run a node and hold its own key on a permissioned chain such as Hyperledger Besu. The contract logic (holder-only transfer, forward-only custody, hash anchoring) stays the same." |
| "Why blockchain at all?" | "The B/L is a document of title shared by companies that don't trust one database. The chain gives one tamper-evident record of who holds the title and what happened to the cargo." |
| "Why not just a database with hashes?" | "The party that owns the database could rewrite both the data and the hashes. My fallback ledger shows exactly that weakness." |
| "Why XGBoost, not deep learning?" | "Tabular data, a few thousand rows: gradient-boosted trees are strong, fast and explainable (SHAP). A neural network would need far more data." |
| "What is MAE / MAPE / R²?" | MAE = average size of the error in hours. MAPE = average % error. R² = share of variation explained (1 = perfect). |
| "How do you stop data leakage?" | "A time split: train on earlier days, test on later days. Each snapshot only uses information known at that moment." |
| "Forecast loses on imports?" | "Yes, on 2 of 6 series the simple baseline is slightly better. I report it rather than hide it; imports are dominated by trade shocks the lags can't see." |
| "Live AIS only covers Finland?" | "It's the free open feed. The data source is pluggable: aisstream.io or satellite AIS gives global coverage without changing the rest." |
| "Security?" | "bcrypt, JWT, role checks, login required for shipment data. Known gaps: the token is in localStorage and the demo has a shared password. Production would use httpOnly cookies and HTTPS." |
| "Did you use AI to build it?" | "Yes, I used an AI coding assistant to help write and debug code. I chose the problem and data, checked the results and tested every module (254 tests), and I can explain each part." |

## 7. Demo order (5 minutes)
1. **Dashboard:** the overview.
2. **Fleet → Live AIS:** real ships right now.
3. **Predict → Real-data model:** scores, then **Replay a real arrival** and talk through the chart.
4. **Predict → Ocean scenarios:** Nhava Sheva → Rotterdam, live weather line, "Why?" bars.
5. **Routes:** Shanghai → Rotterdam, Cape vs Suez, live route weather.
6. **Forecast:** a real LA series; MAPE vs baseline.
7. **Shipment detail:** Verify ✔ → Simulate tampering → Verify ✘ → Restore.
8. **Ledger:** chain status.

## 8. Starting it before the viva
Terminal 1: `cd blockchain` → `npx hardhat node`
Terminal 2: `cd backend` → `uv run task dev`
Terminal 3: `cd frontend` → `npm run dev` → open http://localhost:5173 (login `admin` / `logichain123`)

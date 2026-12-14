# LogiChain AI — Maritime Edition

**An intelligent maritime supply-chain management system using AI, Blockchain and Predictive Analytics.**

Ocean freight moves ~80% of world trade, yet it still runs on paper Bills of Lading, opaque
schedules (only ~50–65% of container vessels arrive on time) and reactive decision-making.
LogiChain AI brings these capabilities together in one platform:

| Module | What it does | Technique |
|---|---|---|
| **AI ETA prediction (real data)** | XGBoost trained and tested on **real AIS ship-tracking data** (Danish Maritime Authority): predicts hours to arrival, beats distance ÷ speed and the ships' own ETAs; *Replay a real arrival* shows it on unseen test days | XGBoost, time-based split, 2 baselines |
| **Ocean voyage scenarios** | What-if delay planner on **simulated** voyages (labelled as such), with per-factor explanations, 80% conformal ranges and **live Open-Meteo route weather** as input | XGBoost + SHAP contributions + split conformal |
| **Voyage route optimization** | Generates real sea-lane alternatives (Suez vs Cape vs Panama), scores them on time, cost, CO₂ and risk; slow-steaming trade-off; multi-port rotation | `searoute` maritime network + Admiralty cubic fuel law + IMO CO₂ factor + Google OR-Tools (TSP) |
| **Container demand forecasting** | Weekly TEU demand per trade lane with confidence bands and capacity recommendations | XGBoost on lag/seasonality features, recursive multi-step forecast |
| **Container inventory & repositioning** | Empty-container stock per port and type (20′ dry, 40′ HC, 40′ reefer), safety stock at a 95% service level, shortage/surplus alerts, and the cheapest plan to move empties (or lease boxes) from surplus to deficit ports | Inventory theory (safety stock, reorder point) + min-cost transportation LP solved with Google OR-Tools (GLOP), compared against a greedy baseline |
| **Blockchain eBL & traceability** | Electronic Bill of Lading as a token; tamper-evident custody trail; title transfer (shipper → bank → consignee); verification | Solidity smart contract on Ethereum (Hardhat), web3.py |
| **Live operations dashboard** | Live vessel map, port congestion, alerts (delay, weather, reefer temperature excursions), KPIs | React, Leaflet, Recharts |
| **Live real-world data** | Real ships live on the map (open AIS feed), live waves / wind / currents where each ship is, and the live weather effect along any optimized route | Fintraffic Digitraffic AIS + Open-Meteo Marine API (both free, no key), cached server-side |
| **Accounts & sign-in** | Email sign-up with roles, email/username login, Google sign-in | JWT, bcrypt, Google Identity Services (ID token verified server-side) |

---

## Architecture

```
 Shipper · Carrier · Port · Consignee · Bank           (role-based JWT login)
                    │
        ┌───────────▼────────────┐
        │  React dashboard (Vite) │  Leaflet maps · Recharts · 8 modules
        └───────────┬────────────┘
                    │ REST /api (JSON)
        ┌───────────▼────────────────────────────────────────────┐
        │                FastAPI backend (Python 3.12)             │
        │  auth · shipments/eBL · fleet · alerts · KPIs            │
        ├──────────────┬──────────────────┬───────────────────────┤
        │ AI & Predictive│ Optimization     │ Blockchain bridge     │
        │ • ETA/delay    │ • sea-lane routes│ • web3.py → Hardhat    │
        │   (XGBoost)    │ • fuel/CO₂/cost  │ • auto-deploy contract │
        │ • demand fcst  │ • OR-Tools TSP   │ • simulated fallback   │
        └──────┬─────────┴──────────────────┴──────────┬────────────┘
               │ SQLAlchemy                             │ JSON-RPC
        ┌──────▼───────────┐                 ┌──────────▼───────────┐
        │ SQLite / Postgres │                 │ EBLRegistry.sol       │
        │ shipments, events │                 │ (Ethereum / Hardhat)  │
        └───────────────────┘                 └──────────────────────┘
```

**Maritime supply-chain flow modelled:** Exporter → Port of Loading (gate-in, loading) → Vessel (in transit) →
Transshipment → Port of Discharge → Customs → Consignee, with every hand-off hashed on-chain.

---

## Quick start (Windows)

Prerequisites: **Python 3.12**, **[uv](https://docs.astral.sh/uv/)** (`pip install uv`), **Node.js 18+**.

Open three terminals (e.g. in VS Code) from the project folder and run one part in each:

| Step | Commands | URL |
|---|---|---|
| 1. Blockchain node *(optional, start first)* | `cd blockchain` → `npm install` (first time) → `npx hardhat node` | http://127.0.0.1:8545 |
| 2. Backend API | `cd backend` → `uv sync` (first time / after dependency changes) → `uv run task dev` | http://localhost:8000/docs |
| 3. Frontend | `cd frontend` → `npm install` (first time) → `npm run dev` | http://localhost:5173 |

The backend is a Python project described by **`backend/pyproject.toml`** and managed with **uv**:

| Command (inside `backend`) | What it does |
|---|---|
| `uv sync` | Creates `.venv` and installs the exact locked dependencies from `uv.lock` |
| `uv sync --extra ocean` | Also installs the Copernicus Marine ocean-data tools |
| `uv run task dev` | Runs the API with uvicorn and auto-reload (`uvicorn app.main:app --reload`) |
| `uv run task start` | Runs the API without auto-reload |
| `uv run task test` | Runs the backend test suite |
| `uv run task train` | Retrains the delay-prediction model |
| `uv run task ports` | Rebuilds the cleaned real port-volume table |
| `uv run task --list` | Lists all tasks |

Settings are read from **`backend/.env`** (copy `backend/.env.example`). In VS Code you can also press **F5 → "Backend: uvicorn (FastAPI)"**.

* The first backend start trains the delay model if it isn't present (~1 min) and seeds demo data.
* If the Hardhat node is running, the backend **auto-deploys the contract** and writes real Ethereum transactions
  (dashboard badge "Ethereum · live chain"). If not, it uses a hash-chained simulated ledger, so the app always works.
* The Hardhat node keeps state in memory. After restarting it, restart the backend and it re-anchors every shipment
  on the new chain.

**Demo logins** (password `logichain123` for all): `admin`, `shipper`, `carrier`, `port`, `consignee`.

### Google sign-in (optional)
1. In Google Cloud Console, open **APIs & Services → OAuth consent screen**. Choose *External*, add an app name and support email, and add yourself as a test user.
2. Open **Credentials → Create credentials → OAuth client ID**, choose **Web application**, and add the authorized JavaScript origin `http://localhost:5173`. No redirect URI is needed.
3. Copy the client ID (`xxxx.apps.googleusercontent.com`) into `backend/.env` as `GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com`.
4. Restart the backend. The login page now shows Google's own *Continue with Google* button. First-time Google users join as *shipper*.

Without a client ID, the Google button explains that it isn't configured yet. Facebook and Apple are shown as *coming soon*.

### Tests
```powershell
cd backend
uv run task test                          # backend test suite (simulated chain, temporary DB)
cd ..\blockchain
npx hardhat test                          # smart-contract tests
```

### Manual setup
```powershell
pip install uv                                # once per computer
cd backend
uv sync                                       # .venv + all dependencies (exact versions from uv.lock)
copy .env.example .env                        # settings (Google client ID, JWT secret, chain mode)
uv run task train                             # optional: retrain the delay model
uv run task dev                               # API on http://localhost:8000 with auto-reload

cd ..\blockchain
npm install
npx hardhat test                              # 7 smart-contract tests
npx hardhat node                              # separate window

cd ..\frontend
npm install
npm run dev
```

### PostgreSQL
SQLite is the default (zero setup). For PostgreSQL: `pip install -e ".[postgres]"` and set
`DATABASE_URL=postgresql+psycopg2://user:pass@localhost:5432/logichain` in `backend/.env`.

---

## Demo script (for the viva, ~7 minutes)

0. **Login page**: sign in with a demo account chip, or show *Create account*.

1. **Dashboard**: 14 vessels moving live on real shipping lanes, port congestion, KPIs, alerts (a reefer temperature
   excursion, delay-risk vessels, congested ports).
2. **Fleet Tracking**: click *MV Ocean Pioneer* to see its planned route (Nhava Sheva → Suez → Rotterdam), scheduled vs AI-predicted ETA,
   and the containers on board.
3. **Delay Predictor**: Nhava Sheva → Rotterdam in July (monsoon) vs January, then with Cape routing. Show the
   *"Why?"* chart (explainable AI) and the model metrics (MAE ~7.4 h vs 14.6 h baseline).
4. **Route Optimizer**: Shanghai → Rotterdam. Suez is shortest, but with the Red Sea risk the balanced objective picks the
   Cape. Switch the objective to *Cost* or *CO₂*, and tick *Avoid Red Sea*. Show the slow-steaming chart (16 → 14 knots ≈ 20%+ less fuel per voyage, cubic law).
   Then the *Multi-stop planner*: OR-Tools finds the shortest port rotation.
5. **Demand Forecast**: Shanghai → Rotterdam, showing the post-peak softening and the Chinese New Year dip, with MAPE about 4–8% (4.8% average across seven lanes).
6. **Container Inventory**: show ports in shortage (e.g. Mundra) and surplus (Rotterdam, LA). Run the repositioning optimizer for 40′ HC: OR-Tools moves empties to where they're needed and leases boxes where that's cheaper, beating the greedy baseline on both cost and CO₂. As `admin`/`carrier`, *Execute plan* and the shortages disappear.
7. **Shipments (eBL)**: log in as `shipper`, create a shipment (mints eBL token), record *Gate In*, transfer title to
   *Meridian Trade Bank* (trade finance), then log in as `carrier` and try to transfer (blocked by the smart contract).
8. **Tamper detection**: log in as `admin`, open a shipment, click *Simulate DB tampering* (changes the weight directly in
   the database), then *Verify on blockchain* turns **red**. *Restore* turns it green again.
9. **Blockchain Ledger**: every MINT / EVENT / TRANSFER with tx hash and block number.

---

## Project structure

```
logichain-maritime/
├── backend/
│   ├── app/
│   │   ├── main.py              FastAPI app, startup (train → seed → anchor on chain)
│   │   ├── routers/api.py       core REST endpoints (docs/API.md)
│   │   ├── routers/auth_ext.py  sign-up, Google sign-in
│   │   ├── routers/inventory.py inventory & repositioning endpoints
│   │   ├── services/
│   │   │   ├── routing.py       sea-lane routes, fuel/CO₂/cost model, OR-Tools rotation
│   │   │   ├── eta_model.py     XGBoost delay prediction + SHAP explanations
│   │   │   ├── demand.py        TEU demand forecasting
│   │   │   ├── inventory.py     empty-container stock, safety stock, OR-Tools repositioning
│   │   │   ├── fleet.py         live vessel simulator (AIS stand-in), weather, congestion
│   │   │   ├── ledger.py        blockchain bridge (Ethereum + simulated), hashing
│   │   │   └── shipments.py     eBL business logic + verification
│   │   ├── models.py            SQLAlchemy ORM
│   │   ├── auth.py              JWT + roles
│   │   └── seed.py              demo organisations, fleet, shipment book
│   └── ml/
│       ├── synth.py             training-data generators (delay drivers, lane demand)
│       ├── train_eta.py         model training + evaluation
│       └── models/              trained model + metrics
│   └── tests/                   pytest suite
├── blockchain/
│   ├── contracts/EBLRegistry.sol
│   ├── test/EBLRegistry.test.js
│   └── scripts/deploy.js
├── frontend/                    React + Vite dashboard
└── docs/API.md                  REST API contract
```

---

## Real-data validation (AIS)

The delay model in the live demo is trained on simulated voyages. To show that the approach works on real
data, `backend/ml/ais_real.py` trains the same XGBoost approach on **real AIS ship-tracking data** from the
Danish Maritime Authority (one week, 10–16 Feb 2025, about 856,000 position reports from cargo ships and tankers after filtering):

* **Arrivals:** 775 real port arrivals by 483 vessels. An arrival is a ship that was under way and then stopped or moored for at least 1 hour.
* **Prediction points:** 20,370, taken every 30 minutes from 1 to 36 hours before each arrival. Each point uses only what was known at that moment: position, speed history, ship size, the ETA the crew broadcast, and the distance to the berth.
* **Time split:** trained on 10–13 Feb and tested on 14–16 Feb, days the model never saw.

| Predicting hours until arrival (test days) | Median error | Mean error | Within ±1 h |
|---|---|---|---|
| **XGBoost model** | **0.97 h (58 min)** | **2.17 h** | **50.8%** |
| Distance ÷ current speed | 1.93 h | 4.01 h | 30.4% |
| Ship's own reported ETA (AIS) | 1.56 h | 9.99 h | 37.2% |

The model's median error is **39% lower than the ship's own ETA** and 50% lower than distance ÷ speed. The ETA
comparison uses only the points where the crew had entered a plausible ETA. Its mean error is high because
crews often leave ETAs days out of date. The Delay Predictor page shows these results under *Validated on real ship data*.

To reproduce: download `aisdk-2025-02-10.zip` to `aisdk-2025-02-16.zip` from http://aisdata.ais.dk/ into
`backend/ml/data/ais_raw/`, then run `python -m ml.ais_real all`. The processed prediction points
(`ml/data/ais_snapshots.csv.gz`) are included, so `python -m ml.ais_real train` works without the 3.7 GB download.
*Contains AIS data from the Danish Maritime Authority.*

**Limitations:** the data covers Danish and nearby waters (short-sea and coastal voyages, up to about 36 h), not long ocean
crossings. The berth position is taken from the actual arrival; in live use it would come from the declared destination port.

---

## Honest notes on data and limitations (be ready for these questions)

* **The live demo's delay model uses simulated training data** (the approach is validated on real AIS, see above). Real AIS archives (NOAA MarineCadastre, Danish Maritime Authority)
  are many GB and need heavy cleaning. `ml/synth.py` generates 24,000 voyages whose delay mechanics follow documented
  drivers: berth congestion, weather exposure, SW monsoon, winter storms, peak season, Chinese New Year, canal queues,
  Panama drought, Red Sea security, vessel age, plus about 4% random disruptions (strikes, breakdowns) that no model can predict.
  That is why R² is about 0.54 rather than 0.99: the model can't predict pure randomness, which is realistic.
  **Future work:** train the live model on global AIS voyages (long ocean crossings) with the same feature schema.
* **Vessel positions are simulated** (time-accelerated ×30) along real sea-lane geometry, standing in for a live AIS feed.
* **Local blockchain.** Hardhat's dev chain uses publicly known test keys, and each organisation is a dev account.
  In production this would be a permissioned consortium chain (e.g. Hyperledger Besu or Fabric) with wallets per organisation.
* **Why not store the whole B/L on-chain?** Privacy and gas cost. Only fingerprints (Keccak-256 hashes) go on-chain,
  which is enough to prove integrity.
* **Industry context:** Maersk/IBM's *TradeLens* (2018–2022) failed mainly because competing carriers wouldn't join a
  platform owned by a rival. The DCSA eBL standard and the UK Electronic Trade Documents Act 2023 now make
  eBLs legally equivalent to paper. A neutral, permissioned network is the realistic path.

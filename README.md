# LogiChain AI — Maritime Edition

**An intelligent maritime supply-chain management system using AI, Blockchain and Predictive Analytics.**

Ocean freight moves ~80% of world trade, yet it still runs on paper Bills of Lading, opaque
schedules (only ~50–65% of container vessels arrive on time) and reactive decision-making.
LogiChain AI brings four capabilities together in one platform:

| Module | What it does | Technique |
|---|---|---|
| **AI Delay & ETA prediction** | Predicts each vessel's arrival delay and explains *why* (weather, congestion, routing, season…) | XGBoost regressor + SHAP contributions |
| **Voyage route optimization** | Generates real sea-lane alternatives (Suez vs Cape vs Panama), scores them on time, cost, CO₂ and risk; slow-steaming trade-off; multi-port rotation | `searoute` maritime network + Admiralty cubic fuel law + IMO CO₂ factor + Google OR-Tools (TSP) |
| **Container demand forecasting** | Weekly TEU demand per trade lane with confidence bands and capacity recommendations | XGBoost on lag/seasonality features, recursive multi-step forecast |
| **Blockchain eBL & traceability** | Electronic Bill of Lading as a token; tamper-evident custody trail; title transfer (shipper → bank → consignee); verification | Solidity smart contract on Ethereum (Hardhat), web3.py |
| **Live operations dashboard** | Live vessel map, port congestion, alerts (delay, weather, reefer temperature excursions), KPIs | React, Leaflet, Recharts |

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

Prerequisites: **Python 3.12** (`py -3.12`), **Node.js 18+**.

Double-click **`start-all.cmd`**. It opens three windows (blockchain node, backend, frontend) and then the browser at
http://localhost:5173. Or start them individually:

| Step | Command | URL |
|---|---|---|
| 1. Blockchain node *(optional)* | `start-chain.cmd` | http://127.0.0.1:8545 |
| 2. Backend API | `start-backend.cmd` | http://localhost:8000/docs |
| 3. Frontend | `start-frontend.cmd` | http://localhost:5173 |

* The first backend start trains the delay model if it isn't present (~1 min) and seeds demo data.
* If the Hardhat node is running, the backend **auto-deploys the contract** and writes real Ethereum transactions
  (dashboard badge "Ethereum · live chain"). If not, it uses a hash-chained simulated ledger, so the app always works.
* The Hardhat node keeps state in memory. After restarting it, restart the backend and it re-anchors every shipment
  on the new chain.

**Demo logins** (password `logichain123` for all): `admin`, `shipper`, `carrier`, `port`, `consignee`.

### Manual setup
```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m ml.train_eta          # optional: retrain the delay model
.venv\Scripts\python -m uvicorn app.main:app --port 8000

cd ..\blockchain
npm install
npx hardhat test                              # 5 smart-contract tests
npx hardhat node                              # separate window

cd ..\frontend
npm install
npm run dev
```

### PostgreSQL
SQLite is the default (zero setup). For PostgreSQL: `pip install psycopg2-binary` and set
`DATABASE_URL=postgresql+psycopg2://user:pass@localhost:5432/logichain` before starting the backend.

---

## Demo script (for the viva, ~6 minutes)

1. **Dashboard**: 14 vessels moving live on real shipping lanes, port congestion, KPIs, alerts (a reefer temperature
   excursion, delay-risk vessels, congested ports).
2. **Fleet Tracking**: click *MV Ocean Pioneer* to see its planned route (Nhava Sheva → Suez → Rotterdam), scheduled vs AI-predicted ETA,
   and the containers on board.
3. **Delay Predictor**: Nhava Sheva → Rotterdam in July (monsoon) vs January, then with Cape routing. Show the
   *"Why?"* chart (explainable AI) and the model metrics (MAE ~7.4 h vs 14.6 h baseline).
4. **Route Optimizer**: Shanghai → Rotterdam. Suez is shortest, but with the Red Sea risk the balanced objective picks the
   Cape. Switch the objective to *Cost* or *CO₂*, and tick *Avoid Red Sea*. Show the slow-steaming chart (16 → 14 knots ≈ 20%+ less fuel per voyage, cubic law).
   Then the *Multi-stop planner*: OR-Tools finds the shortest port rotation.
5. **Demand Forecast**: Shanghai → Rotterdam, showing the post-peak softening and the Chinese New Year dip, with MAPE ~3–5%.
6. **Shipments (eBL)**: log in as `shipper`, create a shipment (mints eBL token), record *Gate In*, transfer title to
   *HDFC Bank Trade Finance* (trade finance), then log in as `carrier` and try to transfer (blocked by the smart contract).
7. **Tamper detection**: log in as `admin`, open a shipment, click *Simulate DB tampering* (changes the weight directly in
   the database), then *Verify on blockchain* turns **red**. *Restore* turns it green again.
8. **Blockchain Ledger**: every MINT / EVENT / TRANSFER with tx hash and block number.

---

## Project structure

```
logichain-maritime/
├── backend/
│   ├── app/
│   │   ├── main.py              FastAPI app, startup (train → seed → anchor on chain)
│   │   ├── routers/api.py       all REST endpoints (docs/API.md)
│   │   ├── services/
│   │   │   ├── routing.py       sea-lane routes, fuel/CO₂/cost model, OR-Tools rotation
│   │   │   ├── eta_model.py     XGBoost delay prediction + SHAP explanations
│   │   │   ├── demand.py        TEU demand forecasting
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
├── blockchain/
│   ├── contracts/EBLRegistry.sol
│   ├── test/EBLRegistry.test.js
│   └── scripts/deploy.js
├── frontend/                    React + Vite dashboard
└── docs/API.md                  REST API contract
```

---

## Honest notes on data and limitations (be ready for these questions)

* **Training data is simulated, not real AIS.** Real AIS archives (NOAA MarineCadastre, Danish Maritime Authority)
  are many GB and need heavy cleaning. `ml/synth.py` generates 24,000 voyages whose delay mechanics follow documented
  drivers: berth congestion, weather exposure, SW monsoon, winter storms, peak season, Chinese New Year, canal queues,
  Panama drought, Red Sea security, vessel age, plus about 4% random disruptions (strikes, breakdowns) that no model can predict.
  That is why R² is about 0.54 rather than 0.99: the model can't predict pure randomness, which is realistic.
  **Future work:** swap in real AIS voyages with the same feature schema. The pipeline doesn't change.
* **Vessel positions are simulated** (time-accelerated ×30) along real sea-lane geometry, standing in for a live AIS feed.
* **Local blockchain.** Hardhat's dev chain uses publicly known test keys, and each organisation is a dev account.
  In production this would be a permissioned consortium chain (e.g. Hyperledger Besu or Fabric) with wallets per organisation.
* **Why not store the whole B/L on-chain?** Privacy and gas cost. Only fingerprints (Keccak-256 hashes) go on-chain,
  which is enough to prove integrity.
* **Industry context:** Maersk/IBM's *TradeLens* (2018–2022) failed mainly because competing carriers wouldn't join a
  platform owned by a rival. The DCSA eBL standard and the UK Electronic Trade Documents Act 2023 now make
  eBLs legally equivalent to paper. A neutral, permissioned network is the realistic path.

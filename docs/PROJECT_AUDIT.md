# LogiChain AI — Project Audit (before rewriting the report)

Audit date: 13 Dec 2026. This audit treats the **source code and the running app** as the truth. The old report
(`LogiChain AI — Maritime Edition Project Report.docx`, dated 30 Nov 2026) is used only for comparison.

## 0. What was and was not inspected

| Inspected | How |
|---|---|
| Backend source (`backend/app`, `backend/ml`): 13 Python service/router files, ~4,600 lines | Read the code |
| Smart contract `blockchain/contracts/EBLRegistry.sol` + Hardhat tests | Read the code |
| Database models (`backend/app/models.py`) | Read the code |
| Frontend routes and pages (`frontend/src`) | Read the code (routes, data calls) |
| Running app on localhost (backend :8000, Hardhat :8545) | Called the live API for current metrics |
| Test suite | `pytest --collect-only`: counted 254 backend tests; 7 contract tests (after the 14 Dec fixes) |
| Old report (.docx) | Extracted all text (about 4,200 words) |
| Git history | 15 commits, 29 Nov – 2 Dec 2026, plus uncommitted work since |

**Not inspected / not available to me:**
- Your **university's prescribed report format** (title page, certificate wording, margins, font). I need this from you.
- The **5 images inside the old .docx** (diagrams and charts): I read the text only, not the pictures.
- **Fresh screenshots** of every page. `docs/screenshots/` has only 3 old ones (dashboard light, dashboard dark, login). New ones are needed.
- **Your personal development notes**: timeline, what you did yourself, what you learned. See Section 11.
- The **viva slide deck** (not needed for the audit).

---

## 1. Features currently implemented (working, tested)

| Module | What it does | Where |
|---|---|---|
| **Accounts and roles** | Email/password login (bcrypt + JWT), self sign-up as shipper/carrier/port/consignee, Google sign-in (ID token verified on server), admin role; role checks on write actions | `auth.py`, `routers/auth_ext.py` |
| **Dashboard** | KPIs, map of simulated fleet and port congestion, alerts (delay, weather, congestion, reefer temperature), refreshing every 10–20 s | `pages/Dashboard.jsx`, `/dashboard/kpis`, `/alerts` |
| **Shipments and eBL** | Create a shipment → mints an electronic Bill of Lading on the blockchain; record custody events; transfer title (holder only); verify the record against the chain | `services/shipments.py`, `routers/api.py` |
| **Tamper demo** | Admin changes a shipment's weight in the database → Verify reports a hash mismatch; Restore fixes it | `/demo/tamper`, `/demo/restore` |
| **Shipment documents** *(new)* | Upload a PDF; its Keccak-256 hash is anchored as a custody event; download and verify a document; check any file against the stored hashes | `routers/documents.py` |
| **Public tracking + QR** *(new)* | `/track/{eBL}` page with no login, showing only non-sensitive fields; QR code on the shipment page | `pages/Track.jsx`, `components/QrCode.jsx` |
| **Delay prediction** | XGBoost predicts voyage delay; SHAP-style per-factor explanation; **80% prediction interval** (split conformal) *(new)* | `services/eta_model.py`, `ml/train_eta.py` |
| **Real-AIS validation** | Second XGBoost model on real Danish AIS data predicts hours-to-arrival; compared with two baselines | `ml/ais_real.py`, `components/RealValidation.jsx` |
| **Route optimizer** | Real sea-lane alternatives (Suez/Cape/Panama) ranked on time, fuel, CO₂, cost and risk; speed trade-off; multi-port rotation with OR-Tools TSP | `services/routing.py`, `pages/RoutesPage.jsx` |
| **Live route weather** *(new, uncommitted)* | Samples real wave, wind and current forecasts (Open-Meteo) along the chosen route and estimates the weather delay | `services/live_data.py`, `RoutesPage.jsx` |
| **Demand forecast** | XGBoost forecasts on **real monthly TEU volumes of the Ports of Los Angeles and Long Beach** *(new)* plus 7 simulated weekly trade lanes; MAPE vs baseline; widening bands | `services/demand.py`, `ml/port_stats.py` |
| **Container inventory** | Safety stock per port/equipment type; min-cost repositioning LP (OR-Tools GLOP) vs a greedy baseline; execute plan; **real empty-container flows at LA/Long Beach** *(new)* | `services/inventory.py`, `pages/Inventory.jsx` |
| **Fleet page** | Tab 1: **live real ships** from the Finnish AIS feed (Digitraffic) with live sea state *(new)*; Tab 2: the simulated 14-vessel fleet | `pages/Fleet.jsx`, `routers/live.py` |
| **Ledger page** | Blockchain status, transaction list, integrity check | `pages/Ledger.jsx` |
| **Reports + notifications** *(new)* | Period summary report (print to PDF); notification bell feed | `routers/insights.py`, `pages/Reports.jsx` |
| **Interface** | Light/dark/system themes, accent palette, Gingham theme *(new)*, ship animations (toggle) *(new)*, responsive layout | `theme.js`, `components/*` |

## 2. Partially implemented

| Feature | What exists | What is missing |
|---|---|---|
| **Delay prediction on real ocean voyages** | The live Predict page uses a model trained on **synthetic** voyages | No model trained on real long ocean voyages. Real data is used only for short-sea validation (Denmark, ≤ 36 h) |
| **Real-AIS ETA model** | Trained and evaluated (one week, Feb 2025) | Not used for live predictions; only one season of data |
| **Live AIS** | Real ships, Finnish/Baltic coast only | No global coverage; live ships are not linked to shipments or used by the AI |
| **Live weather** | Route weather shown on the Routes page | Not fed into the delay model; the speed-loss rule is a rule of thumb, not validated |
| **Blockchain decentralisation** | Real Solidity contract on a local Hardhat node | Single node; the **server holds all organisations' keys**; the admin can override transfers |
| **Inventory** | Real LA/LB empty flows shown | The optimiser's stock levels are still simulated |
| **PostgreSQL** | Supported through `DATABASE_URL` | Not tested in this project; SQLite is used |
| **Notifications** | In-app feed | No email/SMS |

## 3. Planned or mentioned, not implemented

- Copernicus Marine ocean data (toolbox installed; no login and no data downloaded).
- Global AIS (aisstream.io) and NOAA AIS retraining.
- Real port-congestion measurement from AIS.
- Consortium chain (Hyperledger Besu/Fabric), a wallet per organisation, DCSA eBL format.
- Inland legs (rail/truck), customs filing, payments.
- Cloud deployment, HTTPS.
- A "bank" **role** (banks exist only as organisations that can hold title; they cannot log in as a bank role).

## 4. Technologies actually used

| Layer | Actually used |
|---|---|
| Backend | Python 3.12, FastAPI, Uvicorn, SQLAlchemy 2, Pydantic 2, python-dotenv |
| Packaging *(new)* | `pyproject.toml` + **uv** + `uv.lock`; taskipy tasks (`uv run task dev/test/train/ports`) |
| ML / analytics | XGBoost, scikit-learn (split, metrics), pandas, NumPy |
| Optimisation | Google OR-Tools (TSP routing, GLOP LP), searoute, NetworkX |
| Blockchain | Solidity 0.8.24, Hardhat (local chain 31337), web3.py 7 |
| Database | SQLite (11 tables) |
| Auth | python-jose (JWT HS256), passlib/bcrypt, google-auth |
| External data | Digitraffic AIS (live), Open-Meteo Marine and Forecast (live), Danish Maritime Authority AIS (historical), Port of LA and Port of Long Beach TEU statistics |
| Frontend | React 18, Vite, React Router, Leaflet/react-leaflet, Recharts, Axios, lucide-react |
| Testing | pytest + FastAPI TestClient (241 tests), Hardhat + Chai (5 tests) |
| Dev tools | VS Code launch/debug configs, Git/GitHub |

**Not used** (don't claim them): TensorFlow/PyTorch, deep learning, the SHAP library itself (SHAP values come from XGBoost's built-in `pred_contribs`), Docker, any cloud service, Hyperledger, IPFS.

## 5. AI / machine-learning methods actually implemented

1. **Voyage delay model (synthetic data).**
   - XGBoost regressor, 18 features, trained on 19,200 and tested on 4,800 **synthetic** voyages from `ml/synth.py`. Each voyage's delay comes from a hand-written formula plus noise and 4% random disruptions.
   - Results: MAE 7.36 h vs 14.63 h baseline; R² 0.536; 61.6% of predictions within ±6 h.
   - ⚠️ Because the data comes from a formula, the model mainly re-learns that formula. This must be stated plainly.
2. **Explanations.** Per-prediction SHAP contributions from XGBoost `pred_contribs=True`, grouped into readable factors.
3. **Prediction intervals.** Split conformal, calibrated per risk band. 80% target → 79.5% measured coverage, average width ±18.25 h.
4. **Real-AIS ETA model (real data).**
   - Data: Danish Maritime Authority AIS, 10–16 Feb 2025, cargo ships and tankers: 483 vessels, 775 arrivals, 20,370 snapshots.
   - Split by time: trained on 10,709 snapshots before 14 Feb, tested on 9,661 after.
   - Model: XGBoost (MAE objective), 18 features.
   - **Results:**

     | Method | MAE | Median error | Within ±1 h |
     |---|---|---|---|
     | Model | **2.17 h** | **0.97 h** | 50.8% |
     | Distance ÷ speed baseline | 4.01 h | 1.93 h | 30.4% |

     On the 87.5% of snapshots that carry a crew-reported ETA, the median error is 0.95 h for the model and 1.56 h for the ship's own ETA.
   - Limits: one winter week; short-sea voyages only.

## 6. Predictive-analytics methods actually implemented

- **Demand forecast on real data (new):** XGBoost on scale-free lags (t-1..t-3, t-12) and month seasonality, forecast recursively, tested on the last 12 real months. Compared against "same month last year":

| Series | Months of data | Model MAPE | Baseline MAPE | Model better? |
|---|---|---|---|---|
| LA total TEU | 262 | 7.4% | 10.0% | Yes |
| LA loaded imports | 262 | 10.9% | 10.4% | **No** |
| LA empty exports | 262 | 8.8% | 13.4% | Yes |
| Long Beach total TEU | 362 | 7.8% | 8.7% | Yes |
| Long Beach loaded imports | 362 | 10.2% | 9.9% | **No** |
| Long Beach empty exports | 362 | 6.4% | 11.5% | Yes |

  This is an honest, reportable result: the model wins on 4 of 6 real series and loses slightly on imports.
- **Simulated weekly lanes:** 7 lanes, 12-week hold-out (e.g. Shanghai→Rotterdam MAPE 6.1%). Synthetic data, so the result is weak evidence.
- **Safety stock / reorder point** (95% service level formula) and **min-cost transportation LP** for repositioning, compared with a greedy baseline.
- **Weather delay estimate** (new): physics rule of thumb (wave-height speed loss plus current component along the route) on live forecasts. This is a calculation, not machine learning.

## 7. Blockchain functionality actually implemented

- `EBLRegistry.sol`: participants (admin-registered); `issue` (eBL token + document hash); `recordEvent`; `transferTitle` (holder **or admin**); `surrender` (holder **or admin**); views `getEbl`, `custodyEventAt`, `verifyDocument`.
- Backend deploys the contract automatically to Hardhat and signs transactions from Hardhat test accounts mapped to organisations. Only hashes go on-chain.
- Fallback: a hash-chained "simulated ledger" in SQLite when no node is running; shipments re-anchor automatically when the node returns.
- Current live status: Ethereum mode, block 117, 107 transactions, integrity OK.
- **Known weaknesses** (must be in Limitations):
  - single node;
  - the server holds all keys;
  - admin override;
  - `transferTitle` doesn't reject the zero address;
  - any participant can add events to any eBL, and status can go backwards;
  - the fallback ledger sits in the same database it protects.

## 8. Database and backend architecture

- **Three tiers:** React SPA → FastAPI REST API (**45 paths**, Swagger at `/docs`) → SQLite + Ethereum contract.
- **Routers:**
  - `api` (core);
  - `auth_ext`;
  - `documents`;
  - `insights`;
  - `inventory`;
  - `live` *(new)*.
- **Services:**
  - `shipments`;
  - `ledger`;
  - `eta_model`;
  - `routing`;
  - `demand`;
  - `inventory`;
  - `fleet` (simulator);
  - `live_data` *(new)*.
- **11 tables:**
  - `users`, `ports`, `vessels`;
  - `shipments` → `custody_events`, `title_transfers`, `temperature_readings`, `shipment_documents`;
  - `ledger_txs`;
  - `container_stock`, `equipment_moves`.
- **Seed data:** 5 demo users with a shared demo password, 5 extra organisations, 14 fictional vessels, 21 real ports.
- **Known issues:**
  - `GET /shipments` and `/shipments/{id}` don't require a login;
  - the JWT is kept in `localStorage`;
  - there is a default `JWT_SECRET` fallback.

## 9. Website workflows (pages)

| Page | Main workflow |
|---|---|
| Login | Sign in / sign up / Google |
| Track (public) | Enter or scan an eBL number → status timeline, no login |
| Dashboard | Monitor KPIs, map, alerts |
| Fleet | Live AIS ships (filter, select, sea state) / simulated voyages |
| Shipments → Shipment detail | Create shipment → record events → transfer title → upload documents → verify → QR |
| Predict | Enter voyage → delay, ETA, interval, factor chart; real-AIS validation panel |
| Routes | Compare routes, speed trade-off, live route weather; multi-stop planner |
| Forecast | Choose real port series or simulated lane → forecast, bands, MAPE vs baseline |
| Inventory | Stock by port, plan repositioning, execute; real LA/LB empty flows |
| Ledger | Chain status, transactions, integrity |
| Reports | Period summary → print/PDF |

## 10. Changes since the old report (30 Nov 2026)

| Area | Old report says | Current state |
|---|---|---|
| Tests | 199 backend + 5 contract | **254 backend** + 7 contract |
| Demand forecast | Simulated lanes only; "every lane under 8%, 4.8% average" | **Real LA/Long Beach data added**; real results mixed (4 of 6 beat baseline) |
| Fleet | "Simulator stands in for a live AIS feed" | **Live real AIS** (Baltic) added alongside the simulator |
| Weather | Seasonal guess only | **Live Open-Meteo** route weather (display + estimate) |
| Prediction | Point prediction | **+ 80% conformal intervals** |
| Documents | Not present | **PDF upload, hash anchoring, verify** |
| Tracking | Login only | **Public tracking page + QR** |
| Reports/notifications | Not present | **Added** |
| Inventory | Simulated | **+ real empty-container flows** |
| Setup | `start-*.cmd` scripts, requirements.txt | **uv + pyproject.toml**, `.env` config |
| API size | "about 35 endpoints" | 47 paths |
| Roles | "five roles plus admin" incl. bank | **4 self-service roles + admin**; bank is an organisation, not a role |
| Contract | "holder surrenders" | Holder **or admin** can surrender/transfer |
| References | "written from memory; check each" | Still unverified — **must be checked** |

Also: much of the newest work (live data, real port data, uv) is **not yet committed or pushed to GitHub**.

## 11. Questions I need you to answer before writing

1. **University format:** does Sai University give a template (title page, certificate, declaration text, font, spacing, citation style IEEE/APA)? Please share it.
2. **AI assistance:** the code was written with heavy help from Claude, and your guide knows. The report's methodology and declaration should say so honestly (for example, "AI-assisted development; design decisions, testing and evaluation by the student"). How does your university want AI use declared?
3. **Your own journey:** what did *you* personally decide, test or change? For example: choosing the maritime domain, asking for real data instead of synthetic, choosing uv, finding the live-AIS error. I'll only write experiences you confirm.
4. **Timeline:** when did the project start (topic given by the dean, when)? Git only shows 29 Nov – 13 Dec 2026.
5. **AI predictor fix:** do you want the predictor problems (Section 5) fixed **before** the report, so the report describes the improved version? This affects Chapters 5 and 6.
6. **Screenshots:** shall I capture fresh screenshots of every page from the running app?
7. **Output format:** the old report is a Claude Doc exported to Word. Same again, or Word (.docx) directly?

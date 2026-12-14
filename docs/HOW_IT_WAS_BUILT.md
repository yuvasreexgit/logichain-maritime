# How LogiChain AI was built: a study guide

This guide explains **how the project was made with Claude (an AI coding assistant)**, where every dataset came from, how each technical part works (with the real code), and how to run it yourself. Read it in order. Each section ends with a "say this" line for the viva.

---

## 0. The big picture in one analogy

Think of the project as a **restaurant**:

| Restaurant | LogiChain | Technology | Runs on |
|---|---|---|---|
| Dining room and menu | **Frontend**: the website you click | React + Vite | `localhost:5173` |
| Waiter carrying orders | **REST API**: messages in JSON | HTTP (axios → FastAPI) | |
| Kitchen | **Backend**: all the logic | Python + FastAPI | `localhost:8000` |
| Pantry | **Database**: stored records | SQLite (`backend/logichain.db`) | a file |
| Chef's recipes | **AI models**: trained files | XGBoost (`backend/ml/models/*.json`) | files |
| Notary who stamps documents | **Blockchain**: a record nobody can change | Solidity contract on Hardhat | `localhost:8545` |

**Three programs run at the same time:** the blockchain node, the backend and the frontend. That's why there are three start scripts.

> **Say this:** "It's a 3-tier system. The React frontend calls a FastAPI REST API, and the backend uses a SQLite database, XGBoost models and an Ethereum smart contract."

---

## 1. How to run it on your own laptop

### Tools installed on the laptop
| Tool | Why it's needed |
|---|---|
| **Python 3.12** | Runs the backend and trains the AI |
| **Node.js** (includes npm) | Runs the React frontend and Hardhat blockchain |
| **VS Code** | Editor to open and read the code |
| **Git** | Saves versions and uploads to GitHub |

### Running it in VS Code (3 terminals; keep them open while you use the site)
1. Open VS Code → **File → Open Folder** → choose `logichain-maritime`.
2. Open a terminal: **Terminal → New Terminal**. Use the **+** button to make 3 terminals.
3. Terminal 1, the blockchain:
   ```
   cd blockchain
   npx hardhat node
   ```
   Starts a private Ethereum blockchain on port **8545**, with 20 test accounts that have fake ETH.
4. Terminal 2, the backend:
   ```
   cd backend
   uv sync
   uv run task dev
   ```
   - **uv** is a fast Python package manager. `uv sync` creates the project's own Python environment (`.venv`) and installs the **exact** library versions recorded in `uv.lock`. Run it the first time, and again whenever `pyproject.toml` changes.
   - `uv run task dev` runs the **task** called `dev`, defined in `pyproject.toml` under `[tool.taskipy.tasks]`. It runs `uvicorn app.main:app --reload`.
   - **Uvicorn** is the web server that runs FastAPI. `app.main:app` means "in the file `app/main.py`, use the object called `app`". `--reload` restarts the server automatically whenever you save a code change.
   - Other tasks: `uv run task test` (tests), `uv run task train` (retrain the AI), `uv run task --list` (show all).
   - The libraries are listed in **`backend/pyproject.toml`**, the standard Python project file.
   - Settings (Google client ID, JWT secret, blockchain mode) are read from **`backend/.env`**.
   - Or press **F5** in VS Code and pick **"Backend: uvicorn (FastAPI)"**.
5. Terminal 3, the frontend:
   ```
   cd frontend
   npm run dev
   ```
   **Vite** starts the React site on port **5173**.
6. Open `http://localhost:5173`. API documentation is at `http://localhost:8000/docs`.

### What "localhost" means
`localhost` = **this same computer**. The site isn't on the internet; it runs only on your laptop. The number after the colon is the **port**, like a door number. Each program listens on its own door: 5173, 8000 and 8545.

### How the 3 programs talk to each other
```
Browser ──► localhost:5173 (Vite/React)
              │  any request starting with /api is forwarded (proxy, see frontend/vite.config.js)
              ▼
           localhost:8000 (FastAPI backend) ──► SQLite file  backend/logichain.db
              │  web3.py
              ▼
           localhost:8545 (Hardhat blockchain, EBLRegistry contract)
```
- `frontend/vite.config.js` has a **proxy**: when the page calls `/api/shipments`, Vite forwards it to `localhost:8000/api/shipments`. If the backend is off, it returns 503 and the site shows "Backend offline".
- When the backend starts (`backend/app/main.py`), it:
  1. connects to the blockchain;
  2. **auto-deploys the smart contract** if it isn't deployed yet;
  3. fills the database with demo data (`seed.py`) the first time;
  4. loads the AI models.

  If no blockchain is running, it switches to a **simulated ledger** so the site still works. Check which one is active at `localhost:8000/api/health` (`"ledger":"ethereum"` or `"simulated"`).

### Running the tests
```
cd backend
uv run task test                        # 254 backend tests
cd ..\blockchain
npx hardhat test                        # 5 smart-contract tests
```

> **Say this:** "I run it locally: Hardhat on 8545, FastAPI with Uvicorn on 8000, and the React dev server with Vite on 5173. Vite proxies `/api` calls to the backend."

---

## 2. How it was built with Claude (the honest process)

The project was **vibe-coded**: you described what you wanted in plain English, and Claude (an AI coding assistant running on this laptop) wrote the code, ran it, tested it and fixed errors. Your role was the **product owner**: you chose the direction, approved decisions and tested in the browser.

| Phase | What you asked / decided | What Claude did |
|---|---|---|
| 1. Core platform | Maritime supply chain with AI + blockchain + predictive analytics | Created the 3-tier structure, the database models, login, shipments, dashboard and map |
| 2. Blockchain | Tamper-proof Bill of Lading | Wrote `EBLRegistry.sol`, the Hardhat setup, and the web3.py bridge with auto-deploy |
| 3. AI | Delay prediction | Wrote the synthetic voyage generator, trained XGBoost, added SHAP explanations |
| 4. Data honesty | You asked "is this a dummy dataset?" and **approved downloading 3.7 GB of real AIS data** | Wrote `ml/ais_real.py`, which downloads, cleans, builds the dataset and trains/tests on real ships |
| 5. Optimization | Routes, inventory module | Route comparison, OR-Tools TSP, demand forecast, container repositioning LP |
| 6. UI | Ocean theme, rejected "childish" and "AI-looking" designs, picked teal, themes, animation ideas 1, 3 and 4 | Built the React pages, themes and ship animations |
| 7. Extra features | Tracking, documents, Google sign-in (removed Facebook/Apple) | QR codes, public tracking, document hashing, reports, notifications, Google OAuth |
| 8. Quality | Found the login label bug | Wrote 222 automated tests and fixed the bugs they found |
| 9. Delivery | Created the GitHub repo and the Google Cloud OAuth client | Wrote the README, API docs, report and slides; pushed to GitHub |

How Claude "manipulated" the code: it doesn't do anything magic. It uses the same steps a developer uses:
1. **Read** existing files.
2. **Write or edit** files.
3. **Run commands** in the terminal (`pytest`, `npm run dev`, training scripts).
4. **Read the errors** and fix them.
5. **Open the site in a browser** to check it, and take screenshots.

Every change was saved with **Git commits** (`git log` shows the history).

---

## 3. Folder map: what each file does

```
logichain-maritime/
├─ .vscode/                      F5 run settings for the backend (uvicorn) and tests
├─ backend/                      (Python)
│  ├─ pyproject.toml             Python project file: libraries, tasks (uv run task dev), test settings
│  ├─ uv.lock                    exact versions of every library (written by uv sync)
│  ├─ .env / .env.example        settings (Google client ID, JWT secret, chain mode); .env is private
│  ├─ logichain.db               the SQLite database (one file)
│  ├─ app/
│  │  ├─ main.py                 starts FastAPI: connect ledger, seed data, load models
│  │  ├─ config.py               settings (ports, secret key, blockchain URL)
│  │  ├─ db.py / models.py       database connection + tables (SQLAlchemy)
│  │  ├─ schemas.py              shapes of JSON in/out (Pydantic validation)
│  │  ├─ auth.py                 bcrypt passwords, JWT tokens, role checks
│  │  ├─ reference_data.py       21 real ports (location, congestion), vessels, organisations
│  │  ├─ seed.py                 creates demo users, shipments and events the first time
│  │  ├─ routers/                the API URLs
│  │  │  ├─ api.py               shipments, verify, predict, routes, forecast, dashboard
│  │  │  ├─ auth_ext.py          register, Google sign-in
│  │  │  ├─ inventory.py         container stock + repositioning
│  │  │  ├─ documents.py         document upload/verify, public tracking
│  │  │  └─ insights.py          reports, notifications
│  │  └─ services/               the real logic ("kitchen")
│  │     ├─ ledger.py            hashing + blockchain (Ethereum or simulated)
│  │     ├─ eta_model.py         delay prediction, SHAP, confidence range
│  │     ├─ demand.py            demand forecasting
│  │     ├─ routing.py           route comparison + OR-Tools TSP
│  │     ├─ inventory.py         safety stock + linear programming
│  │     ├─ fleet.py             simulated moving ships, weather, congestion
│  │     └─ shipments.py         creating shipments and custody events
│  ├─ ml/                        machine learning
│  │  ├─ synth.py                generates the simulated voyage + demand data
│  │  ├─ train_eta.py            trains the delay model
│  │  ├─ ais_real.py             real AIS pipeline (extract → build → train)
│  │  ├─ data/                   voyages_synthetic.csv, ais_snapshots.csv.gz, route_table.json
│  │  └─ models/                 eta_xgb.json, eta_real_xgb.json (+ *_meta.json results)
│  └─ tests/                     217 pytest tests
├─ blockchain/                   (JavaScript + Solidity)
│  ├─ contracts/EBLRegistry.sol  the smart contract
│  ├─ test/EBLRegistry.test.js   5 contract tests
│  ├─ scripts/deploy.js          manual deploy script
│  └─ hardhat.config.js          blockchain settings
├─ frontend/                     (JavaScript + React)
│  ├─ vite.config.js             dev server + /api proxy
│  └─ src/
│     ├─ main.jsx                starts React, defines page routes
│     ├─ api.js                  axios: sends the JWT token with every request
│     ├─ auth.jsx                who is logged in
│     ├─ pages/                  one file per page (Dashboard, Shipments, Predict, RoutesPage,
│     │                          Forecast, Inventory, Ledger, Reports, Track, Login…)
│     ├─ components/             reusable pieces (WorldMap, CustodyChain, QrCode…)
│     └─ styles.css, theme.js    look, themes, colours
└─ docs/                         API.md, screenshots, this guide
```

---

## 4. The data: where it came from and what was done to it

| Dataset | Real or simulated | Where it came from | File |
|---|---|---|---|
| 21 ports (name, lat/long, typical congestion) | **Real** locations | Typed in from public port information | `app/reference_data.py` |
| Sea routes and distances | **Real** sea lanes | The `searoute` Python library (a global maritime network) | `ml/data/route_table.json` |
| 24,000 voyages with delays | **Simulated** | Generated by code from real delay causes | `ml/data/voyages_synthetic.csv` |
| **Monthly container volumes, Los Angeles + Long Beach** (624 months) | **Real** | Official port statistics websites (see `ml/data/real/SOURCES.md`) | `ml/data/real/port_teu_monthly.csv` |
| Weekly container demand (7 lanes, 3 years) | **Simulated** | Generated by code with trend, seasons, CNY | made in `ml/synth.py` |
| AIS ship tracking (7 days, 3.7 GB) | **Real** | Danish Maritime Authority, `http://aisdata.ais.dk/` | `ml/data/ais_snapshots.csv.gz` |
| **Live ship positions** (≈600 ships, every 30 s) | **Real, live** | Fintraffic **Digitraffic** open AIS feed (Baltic Sea), free, no key | fetched live by `app/services/live_data.py` |
| **Live waves, wind, currents** | **Real, live** | **Open-Meteo** Marine + Forecast API, free, no key | fetched live by `app/services/live_data.py` |
| Shipments, users, containers | Demo | `seed.py` | `backend/logichain.db` |

### 4.1 How the simulated voyage data was made (`ml/synth.py`)
Real delay data belongs to shipping companies and is private. So the code **builds voyages one by one**:
1. Pick a random real route (e.g. Shanghai → Rotterdam via Cape), a ship type, a size, an age, a speed and a month.
2. Work out features: congestion at both ports, weather severity, and whether it's monsoon, winter, peak season or Chinese New Year.
3. Calculate the delay with a **formula based on real causes**. This is the real code:
```python
d += 22 * origin_congestion**2 + 34 * dest_congestion**2     # waiting for a berth
d += distance/1000 * 3.8 * weather_severity**1.5              # bad weather on the way
d += monsoon_exposure * (3 + 11 * weather_severity)           # SW monsoon
d += winter_exposure  * (3 + 12 * weather_severity)           # winter storms
d += peak_season * 10 * dest_congestion                       # Aug–Oct rush
d += cny_exposure * 14                                        # Chinese New Year
d += via_suez * random_queue  ;  d += red_sea * 8             # canal queue, security
d += 0.7 * max(0, vessel_age - 10)                            # old ships break down
d -= 1.1 * (speed - 16)                                       # faster ship can catch up
d += random_noise                                             # real life is messy
if 4% chance: d += 24..96 hours                               # strike / breakdown
```
4. Repeat 24,000 times → save as CSV.

**Important for the viva:** the model doesn't see this formula. It only sees the inputs and the answers, and has to **learn** the pattern, the same way it would learn from a real company's history.

### 4.2 How the real AIS data was used (`ml/ais_real.py`)
**AIS** = the radio message every large ship must broadcast (position, speed, heading, destination, its own ETA). Denmark publishes its AIS recordings for free.

The pipeline has 3 steps (`python -m ml.ais_real extract | build | train`):
1. **Extract.** Read each daily zip file (about 500 MB each) **without unzipping to disk**. Keep only cargo ships and tankers, and keep one report per ship every 5 minutes (thinning).
2. **Build.** For each ship, **detect real arrivals**: the ship was moving, then stopped or moored for at least 1 hour. Before each arrival, create "snapshots" every 30 minutes (1–36 h before). Each snapshot holds only what was known at that moment: position, speed history, ship size, the crew's own ETA, distance to the berth. The **answer (target)** is how many hours later it actually arrived.
3. **Train and test.** Train XGBoost on the **first 4 days** and test on the **last 3 days** (a time split, so the model never sees the future). Compare against 2 baselines: the ship's own broadcast ETA, and distance ÷ speed.

Result: **775 real arrivals by 483 ships**, typical error about **58 minutes**, **39% better than the ships' own ETA**. Results are saved in `ml/models/eta_real_meta.json` and shown on the Delay Prediction page.

> **Say this:** "Training data is simulated from real delay factors because company data is private. To check the method on real data, I validated it on 3.7 GB of real AIS data from the Danish Maritime Authority, using a time-based split."

---

## 5. Each technical part, explained with the real code

### 5.1 Login and security (`app/auth.py`, `frontend/src/api.js`)
- **bcrypt** hashes passwords, so the database never stores the real password. At login, bcrypt checks the typed password against the hash.
- **JWT (JSON Web Token)**: after login, the server gives a signed token. The browser saves it (`localStorage`) and `api.js` sends it with every request as `Authorization: Bearer <token>`. The server checks the signature, so the token can't be faked.
- **Roles**: every write API checks the role (shipper, carrier, port, consignee, admin) before allowing an action. A bank is an *organisation* that can hold the title, not a login role. Reading shipments also needs a login (401 without one); only `/track/{eBL}` is public and shows non-sensitive fields.
- **Google sign-in**: Google gives the browser an ID token. The backend verifies it with Google's library (`google-auth`) using the project's public **Client ID**.

### 5.2 REST API (`app/routers/*.py`)
FastAPI turns Python functions into web URLs, for example:
- `GET /api/shipments` → list shipments (JSON)
- `POST /api/shipments` → create one (and mint the eBL on the blockchain)
- `GET /api/shipments/{id}/verify` → check against the blockchain
- `POST /api/predict` → predict a delay

**Pydantic** (`schemas.py`) checks that incoming JSON has the right fields and types. FastAPI auto-generates the documentation at `/docs`.

### 5.3 Blockchain: hashing, contract, verify (`app/services/ledger.py`, `EBLRegistry.sol`)
**Step 1: make a fingerprint.** The real code:
```python
def canonical(obj):                 # same data → always exactly the same text
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))

def document_payload(s):            # the fields that make up the Bill of Lading
    return {"ebl_number", "container_no", "cargo", "weight_t", "teu",
            "shipper", "consignee", "origin", "destination", "vessel_id", ...}

def document_hash(s):
    return keccak_hex(canonical(document_payload(s)))   # Keccak-256 → 0x8f3a…
```
**Canonical JSON** matters because the same data must always give the same text, with keys sorted and no spaces. Otherwise the hash would change for no reason.

**Step 2: store it on-chain.** When a shipment is created, the backend calls the contract's `issue()` with the hash. Each custody event (gate in, loaded…) gets its own hash through `recordEvent()`. The contract stores these; **once written, they can't be changed**.

**Step 3: verify.** `GET /shipments/{id}/verify`:
1. reads the shipment from the database;
2. calculates the hash again;
3. reads the stored hash from the contract (`getEbl`, `custodyEventAt`);
4. compares them. If they're equal, it's **valid**. If they differ, the response says which part doesn't match, and the Custody Chain on screen **snaps** at that step.

**Ownership:** `transferTitle()` in Solidity checks `msg.sender == current holder`, so only the current owner can pass the title on (Exporter → Bank → Buyer). It also refuses the zero address `0x000…`, because a title sent there would be lost forever. `surrender()` closes it at delivery.

**Forward-only custody:** `recordEvent()` refuses a status that goes backwards (Delivered → Booked). The only exception is a ship leaving a transshipment port (transshipment → in transit). The API enforces the same rule, so the database and the chain agree.

**Contract upgrades:** when the Solidity code changes, the backend notices that the compiled bytecode differs from the deployed one. It deploys a fresh contract and re-anchors all shipments to it (`_contract_changed`, `resync`).

**Wallets:** Hardhat gives 20 test accounts. Each organisation (shipper, bank, etc.) is mapped to one account and registered in the contract by `registerParticipant()` during auto-deploy.

**Fallback:** if Hardhat isn't running, `SimulatedLedger` keeps a hash-linked chain in the database (each block's hash includes the previous hash, like a real blockchain), so the demo still works.

**Tamper demo:** on a shipment page, **Simulate DB tampering** changes the cargo **weight** directly in the database, as a hacker would (`POST /api/demo/tamper/{id}`). **Verify on blockchain** catches it. **Restore DB record** puts it back.

> **Say this:** "Only the Keccak-256 hash goes on-chain. The full record stays in the database for privacy and cost. Verify recomputes the hash from the database and compares it with the on-chain value, so any edit is detected."

### 5.4 Delay prediction AI (`ml/train_eta.py`, `app/services/eta_model.py`)
- **Model:** `XGBRegressor(n_estimators=600, max_depth=6, learning_rate=0.05, subsample=0.85)`
  - `n_estimators=600` → 600 small decision trees
  - `max_depth=6` → each tree asks at most 6 yes/no questions
  - `learning_rate=0.05` → each new tree corrects only a small part of the error (careful learning)
  - `subsample=0.85` → each tree sees a random 85% of the rows (prevents overfitting)
- **Gradient boosting**: tree 1 makes a guess; tree 2 learns the **mistakes** of tree 1; tree 3 learns what's left, and so on. The final answer is the sum of all trees.
- **Features (18):** distance, via Suez/Cape/Panama, Red Sea, ship type, TEU size, age, speed, month (as sin/cos so December and January are close), weather, origin and destination congestion, monsoon, winter, peak season, CNY.
- **Train/test split:** 80/20 (`train_test_split`).
- **Metric: MAE = 7.4 hours**, against 14.6 h for a "historical average" baseline.
- **SHAP:** XGBoost's `pred_contribs=True` gives each feature's contribution in hours, e.g. "Destination congestion +6.2 h". The contributions add up exactly to the prediction.
- **Confidence range: split conformal prediction.** A separate calibration set of 6,000 voyages measures how wrong the model usually is, and the range is set so that **80% of real delays fall inside it**. It's done per risk band, so risky voyages get wider ranges.

### 5.4b The REAL-data ETA model, and why the Predict page leads with it
The model above learns from **simulated** voyages, so it can only re-learn the rules that made the data. That's why the Predict page now has two tabs:

1. **Real-data ETA model (default tab).** `ml/ais_real.py` uses **real AIS position reports** from the Danish Maritime Authority (10–16 Feb 2025: 483 cargo ships and tankers, 775 real arrivals, 20,370 prediction points).
   - **Arrival detection:** a ship going faster than 5 kn comes to rest (under 0.5 kn or "Moored") for at least 1 hour.
   - **Snapshots:** every 30 minutes, 1–36 h before arrival, using only what was known at that moment (position, speed history, ship size, the crew's broadcast ETA).
   - **Target:** the real hours left.
   - **Time split:** trained on days up to 13 Feb, tested on 14–16 Feb, days it never saw. This prevents "looking into the future".
   - **Results on test days:**

     | Method | MAE | Median error | Within ±1 h |
     |---|---|---|---|
     | Model | 2.17 h | 58 min | 51% |
     | Distance ÷ speed | 4.01 h | 1.93 h | — |
     | Ship's own ETA (median) | — | 1.56 h | — |

   - **Replay a real arrival** (`app/services/real_eta.py`, `/api/predict/real-arrivals`): pick any of 285 real test arrivals. The chart shows, every 30 minutes, the true hours left against the model, distance ÷ speed and the crew's ETA. Averaged per arrival: **model 1.99 h vs distance ÷ speed 3.53 h**.
2. **Ocean voyage scenarios.** The simulated model, now **labelled honestly** as a what-if planner.
   - **Weather is now real:** if weather is on *auto* and departure is within 14 days, the backend samples the **live Open-Meteo wave and wind forecast** along the actual sea route. It turns the worst wave height into the model's weather input: `severity = max_wave_m / 7`, kept between 0.1 and 0.95. Otherwise it falls back to the seasonal average. The page shows which source was used.

> **Say this:** "The accuracy claim of my project comes from real data: on three unseen days of real Danish AIS traffic, the model's typical error is under an hour, half that of distance ÷ speed and lower than the ships' own broadcast ETAs. The ocean-voyage model is a scenario tool built on published delay drivers; I label it as such, and it now uses the live weather forecast along the route."

### 5.5a Real port data: forecast + empty containers (`ml/port_stats.py`)
- **Data:** monthly TEU from the **Port of Los Angeles** (2005–2026) and the **Port of Long Beach** (1996–2026): loaded and empty imports and exports. Copied from the official websites; the column sums were checked against the sites.
- **Cleaning:** the official total is used. One obvious typo (LA, Nov 2020 published as "889.748") is rebuilt from its parts. 3 Long Beach months where parts ≠ total are flagged.
- **Model:** XGBoost on **scale-free** features: past months (1, 2, 3 and 12 months ago) divided by the last-12-month average, plus the month of the year. Trees can't extrapolate growth, so the model learns the *shape* of demand and the level comes from the data.
- **Honest test:** the last 12 real months are hidden, then forecast. **LA total: MAPE 7.4%** against **10.0%** for the "same month last year" baseline. The page shows this backtest.
- **Real finding (Inventory page):** **72–77% of containers leaving LA and Long Beach go out empty.** That's the real imbalance the repositioning optimizer manages.

### 5.5 Demand forecast (`app/services/demand.py`)
- **Model:** XGBoost on **lag features**. To predict this week, it looks at the last 1, 2, 3 and 4 weeks **and the same week last year** (lag 52, for seasonality), plus rolling averages and week-of-year.
- **Recursive forecasting:** predict next week → use that prediction as input for the week after → and so on, up to 26 weeks.
- **Test:** the last 12 weeks are hidden and then predicted. **MAPE = 4.8%** (the average % error).

### 5.6 Route optimizer (`app/services/routing.py`)
- **searoute** gives the real sea path and distance for each option (Suez, Cape, Panama).
- **Fuel:** fuel use grows with **speed³** (cube law), so slowing from 16 to 14 knots saves about 23%.
- **CO₂ = fuel × 3.114** (the IMO emission factor for heavy fuel oil).
- **Cost** = fuel + canal fees + daily ship charter + war-risk insurance (Red Sea).
- **Multi-port planner:** Google **OR-Tools** solves the **Travelling Salesman Problem**, the shortest order to visit several ports.

### 5.7 Container inventory (`app/services/inventory.py`)
- **Safety stock = z × σ × √(lead time)**, with **z = 1.65** for a 95% service level. It's the minimum number of empty containers a port should keep.
- Each port is labelled shortage / low / healthy / surplus.
- **Repositioning = a linear program (transportation problem)** solved with OR-Tools' **GLOP** solver:
  - surplus ports **supply** containers, shortage ports **need** them;
  - cost per TEU = sea distance × cost per mile, or **leasing** a new container;
  - the solver finds the **cheapest** set of moves.
- It's compared with a simple "nearest port" rule: **5–15% cheaper**.

### 5.8 Moving ships on the map (`app/services/fleet.py`)
- 14 simulated vessels follow real searoute paths. Their position is calculated from the clock (sped up 30×), so they move every time the dashboard refreshes.
- Weather and congestion change with season and time; the delay model colours each ship by risk.
- **In real use**, these positions would come from a **live AIS feed** instead.

### 5.8a LIVE data: real ships and real sea conditions (`app/services/live_data.py`, `app/routers/live.py`)
- **Fleet Tracking → "Live AIS · real ships"** shows real ships *right now*. Every ship over 300 GT must broadcast **AIS** (position, speed, heading, name) by law. Finland's traffic agency **Fintraffic** receives these broadcasts at its coastal stations and republishes them free on **Digitraffic** (`https://meri.digitraffic.fi/api/ais/v1/locations` for positions, `/vessels` for names and types). The backend joins the two by **MMSI** (each ship's radio ID), drops positions older than 30 minutes and impossible speeds (search-and-rescue aircraft also use AIS), and caches the answer for 30 s.
- **Click a ship** to see the **live sea state** where it is: wave height and period, swell, wind and surface current from **Open-Meteo** (`marine-api.open-meteo.com`), which runs public wave models (ECMWF, DWD, MeteoFrance) and Copernicus current models. Cached 15 min on a 0.25° grid.
- **Route Optimizer → "Live sea conditions along this route"** samples 20 points along the chosen route, gets the live waves, wind and current at each, and estimates the **weather effect** on voyage time:
  - waves slow a ship (rule of thumb: 0% below 2 m, 3–7% at 2–4 m, 15% at 4–6 m, 25% above 6 m);
  - a current along the ship's direction adds to or subtracts from its speed (`current × cos(current direction − route bearing)`);
  - weather effect = time at the adjusted speeds − calm-water time. Negative means following currents make the voyage faster.
- **Honest limits:** the free AIS feed only covers Finnish coastal stations (Baltic Sea); worldwide live AIS needs a free key from aisstream.io or a paid provider. The route weather uses conditions *now* for the whole voyage, so it's a snapshot, not a 2-week forecast.
- If a provider is down, the last good answer is shown and marked *stale*. `LIVE_DATA=0` in `backend/.env` turns live feeds off.

> **Say this:** "The Fleet page shows real ships live from the open Digitraffic AIS feed, and the route optimizer pulls live waves, wind and currents from Open-Meteo to estimate the weather effect on the voyage. Both are free public APIs, cached so we don't overload them."

### 5.9 Frontend (`frontend/src`)
- **React**: the UI is built from components (small reusable pieces) like `WorldMap`, `CustodyChain` and `QrCode`.
- **react-router**: each URL shows a page (`/shipments`, `/predict`, `/track`…).
- **axios** (`api.js`) calls the backend and adds the JWT token automatically.
- **Leaflet** draws the map, **Recharts** draws the charts, and **lucide-react** provides the icons.
- Themes are CSS variables (`theme.js`); your choice is saved in `localStorage`.

---

## 6. One click, the full journey: "Verify on blockchain"

1. You click **Verify** on a shipment page (`ShipmentDetail.jsx`).
2. `api.js` sends `GET /api/shipments/12/verify` with your JWT token.
3. Vite's proxy forwards it to FastAPI on port 8000.
4. FastAPI checks the token (`auth.py`), then calls the verify logic.
5. `ledger.py` loads the shipment from SQLite, runs `canonical()` → `keccak` to get a fresh hash.
6. `web3.py` asks the contract on port 8545 for the stored hash.
7. It compares the two and returns JSON like `{"valid": true, ...}`.
8. React shows ✅, and `CustodyChain.jsx` turns the links green (or snaps them if tampered).

If you can explain this journey, you understand the whole architecture.

---

## 7. Practice viva questions (answer them aloud)

1. **What problem does your project solve?** Delays nobody can predict, forgeable paper Bills of Lading, and empty-container imbalance.
2. **What's your architecture?** 3-tier: React frontend → FastAPI REST API → SQLite + XGBoost + Ethereum smart contract.
3. **Why store only the hash on the blockchain?** It's cheap, private, and still detects any change.
4. **What's Keccak-256?** The hash function Ethereum uses: any input → a 256-bit fingerprint, and a tiny change gives a totally different hash.
5. **Can't someone just edit the blockchain too?** No. Every block is linked to the previous one by hashes and copied across nodes, and the contract has no function to edit a stored hash.
6. **Your blockchain is local. Is that real?** It's a real Ethereum node (Hardhat) running locally for development. In production it would be a consortium network shared by the companies, banks and ports.
7. **Why XGBoost and not a neural network?** It suits tabular data best, trains fast, needs less data, and supports SHAP explanations.
8. **What's overfitting, and how did you prevent it?** Memorising instead of learning. Prevented with a train/test split, subsampling, limited tree depth and a small learning rate.
9. **Your data is simulated. Isn't that a weakness?** Company data is private, so I simulated it from real causes **and validated the method on real AIS data**, where it beat the ships' own ETA by 39%.
10. **What's AIS?** The automatic identification system: position broadcasts every large ship must send by IMO rules.
11. **What's MAE, and what's MAPE?** MAE is the average error in hours. MAPE is the average error in percent.
12. **What's SHAP?** It splits a prediction into each feature's contribution, so the model is explainable.
13. **What does OR-Tools do in your project?** It solves the TSP for port order and a linear program for container moves.
14. **How does login work?** bcrypt-hashed passwords; a JWT token after login; role checks on every API.
15. **How do you run it?** Hardhat node on 8545, the FastAPI backend with Uvicorn on 8000, and the React/Vite frontend on 5173.
16. **How did you test it?** 217 pytest tests on the backend and 5 Hardhat tests on the contract, all passing.
17. **What did you do, and what did the AI do?** I defined the problem and features, made the key decisions (like validating on real AIS data), designed the UI and tested it. Claude wrote most of the code under my direction, and I studied how each part works.

---

## 8. Hands-on practice (do these once; they build real confidence)

1. Start the 3 parts in 3 VS Code terminals (section 1) and open the site.
2. Open `localhost:8000/docs` → try `GET /api/health`.
3. Open a shipment → **Verify on blockchain** → **Simulate DB tampering** → **Verify** again → **Restore DB record** → **Verify**. Watch the chain snap and heal.
4. In VS Code, open `backend/app/services/ledger.py` and find `document_hash`.
5. Open `backend/ml/synth.py` and find `true_delay_hours`. Read the delay formula.
6. Run the tests: `cd backend` then `.venv\Scripts\python -m pytest -q` and watch 217 pass.
7. On the Delay Prediction page, change the month to July on an Indian Ocean route and watch the monsoon bar grow in the "Why?" chart.

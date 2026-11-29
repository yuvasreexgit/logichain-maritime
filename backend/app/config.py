"""Central configuration. Every value can be overridden with an environment variable."""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent
ML_DIR = BACKEND_DIR / "ml"
MODEL_DIR = ML_DIR / "models"
DATA_DIR = ML_DIR / "data"

# Database: SQLite by default so the project runs anywhere with zero setup.
# For PostgreSQL set e.g. DATABASE_URL=postgresql+psycopg2://user:pass@localhost:5432/logichain
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(BACKEND_DIR / 'logichain.db').as_posix()}")

# Auth
JWT_SECRET = os.getenv("JWT_SECRET", "change-me-logichain-maritime-dev-secret")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "720"))

# Blockchain: if a Hardhat node is reachable and the contract is deployed, the backend
# writes real transactions; otherwise it falls back to a hash-chained simulated ledger.
ETH_RPC_URL = os.getenv("ETH_RPC_URL", "http://127.0.0.1:8545")
DEPLOYMENT_FILE = Path(os.getenv("DEPLOYMENT_FILE", PROJECT_DIR / "blockchain" / "deployments" / "localhost.json"))
CHAIN_MODE = os.getenv("CHAIN_MODE", "auto")  # auto | ethereum | simulated

# Live fleet simulation: 1 real second = SIM_SPEEDUP simulated seconds.
SIM_SPEEDUP = float(os.getenv("SIM_SPEEDUP", "30"))

# Economics used by the route optimizer
FUEL_PRICE_USD_T = float(os.getenv("FUEL_PRICE_USD_T", "620"))   # VLSFO, USD per tonne
CO2_PER_T_FUEL = 3.114                                              # IMO emission factor (HFO/VLSFO)

CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")

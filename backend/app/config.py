"""Central configuration. Every value can be overridden with an environment variable."""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent

# Settings from backend/.env (copy .env.example). Real environment variables win over the file.
try:
    from dotenv import load_dotenv
    load_dotenv(BACKEND_DIR / ".env", override=False)
except ImportError:  # python-dotenv not installed: plain environment variables still work
    pass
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

# Free live data feeds (no API keys): Digitraffic AIS ships and Open-Meteo marine weather. LIVE_DATA=0 turns them off.
LIVE_DATA = os.getenv("LIVE_DATA", "1").lower() not in ("0", "false", "no", "off")
DIGITRAFFIC_URL = os.getenv("DIGITRAFFIC_URL", "https://meri.digitraffic.fi")
OPEN_METEO_MARINE_URL = os.getenv("OPEN_METEO_MARINE_URL", "https://marine-api.open-meteo.com/v1/marine")
OPEN_METEO_FORECAST_URL = os.getenv("OPEN_METEO_FORECAST_URL", "https://api.open-meteo.com/v1/forecast")

CORS_ORIGINS =os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")

"""Shared fixtures for the LogiChain AI backend test suite.

The environment MUST be configured before `app` is imported, because `app.config`
reads DATABASE_URL / CHAIN_MODE at import time. A throw-away SQLite file in a temp
directory is used so the developer database (backend/logichain.db) is never touched,
and CHAIN_MODE=simulated keeps the tests independent of any running Hardhat node.
"""
from __future__ import annotations

import atexit
import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest

_TMP_DIR = Path(tempfile.mkdtemp(prefix="logichain-tests-"))
_DB_FILE = _TMP_DIR / "test.db"

os.environ["CHAIN_MODE"] = "simulated"
os.environ["LIVE_DATA"] = "0"  # never call live web APIs from tests (test_live switches it on with fakes)
os.environ["DATABASE_URL"] = f"sqlite:///{_DB_FILE.as_posix()}"
os.environ.setdefault("JWT_SECRET", "test-secret")

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

from app import config  # noqa: E402
from app.main import app  # noqa: E402

DEMO_PASSWORD = "logichain123"
ROLES = ("admin", "shipper", "carrier", "port", "consignee")

# Guard rails: fail loudly rather than run against the real database / chain.
assert config.CHAIN_MODE == "simulated", config.CHAIN_MODE
assert "logichain.db" not in config.DATABASE_URL, config.DATABASE_URL
assert (config.MODEL_DIR / "eta_xgb.json").exists(), "ETA model missing - startup would retrain"


@pytest.fixture(scope="session")
def client():
    """Session-wide client; the context manager runs the lifespan (tables, model, ledger, seed)."""
    with TestClient(app) as c:
        yield c


@atexit.register
def _cleanup_tmp_db():
    from app.db import engine
    engine.dispose()  # release the SQLite file handle (Windows locks open files)
    shutil.rmtree(_TMP_DIR, ignore_errors=True)


def _login(client, username: str) -> dict:
    r = client.post("/api/auth/login", json={"username": username, "password": DEMO_PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def tokens(client) -> dict[str, dict]:
    """Auth headers for every demo role, logged in once per session."""
    return {role: _login(client, role) for role in ROLES}


@pytest.fixture
def admin_headers(tokens):
    return tokens["admin"]


@pytest.fixture
def shipper_headers(tokens):
    return tokens["shipper"]


@pytest.fixture
def carrier_headers(tokens):
    return tokens["carrier"]


@pytest.fixture
def port_headers(tokens):
    return tokens["port"]


@pytest.fixture
def consignee_headers(tokens):
    return tokens["consignee"]


def shipment_payload(**overrides) -> dict:
    body = {
        "container_no": "TSTU1234567", "cargo": "Test Cargo", "cargo_type": "dry", "weight_t": 20.0, "teu": 1,
        "consignee": "Maasvlakte Imports BV", "vessel_id": 1, "origin": "INNSA", "destination": "NLRTM",
    }
    body.update(overrides)
    return body


@pytest.fixture
def new_shipment(client, shipper_headers):
    """Factory creating a fresh shipment as the demo shipper (Konkan Exports Ltd)."""
    def make(**overrides) -> dict:
        r = client.post("/api/shipments", json=shipment_payload(**overrides), headers=shipper_headers)
        assert r.status_code == 200, r.text
        return r.json()
    return make


_ADMIN_AUTH: dict = {}


def admin_auth(client) -> dict:
    """Authorization header for read calls that need a login (cached admin token)."""
    if not _ADMIN_AUTH:
        r = client.post("/api/auth/login", json={"username": "admin", "password": DEMO_PASSWORD})
        _ADMIN_AUTH["Authorization"] = f"Bearer {r.json()['access_token']}"
    return dict(_ADMIN_AUTH)

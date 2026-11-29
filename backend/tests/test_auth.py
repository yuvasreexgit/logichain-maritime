"""Authentication (JWT) and role-based access control."""
import pytest

from tests.conftest import DEMO_PASSWORD, ROLES, shipment_payload

EXPECTED_ORG = {
    "admin": "LogiChain Ops", "shipper": "Tata Exports Ltd", "carrier": "Oceanic Lines",
    "port": "JNPT Terminal Authority", "consignee": "Rotterdam Imports BV",
}


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "ledger": "simulated"}


@pytest.mark.parametrize("role", ROLES)
def test_login_ok_for_every_demo_role(client, role):
    r = client.post("/api/auth/login", json={"username": role, "password": DEMO_PASSWORD})
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"].count(".") == 2  # header.payload.signature
    assert body["user"]["username"] == role
    assert body["user"]["role"] == role
    assert body["user"]["organisation"] == EXPECTED_ORG[role]
    assert body["user"]["wallet"].startswith("0x") and len(body["user"]["wallet"]) == 42


def test_login_username_is_case_and_whitespace_insensitive(client):
    r = client.post("/api/auth/login", json={"username": "  Shipper ", "password": DEMO_PASSWORD})
    assert r.status_code == 200
    assert r.json()["user"]["username"] == "shipper"


def test_login_bad_password(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "wrong"})
    assert r.status_code == 401
    assert "access_token" not in r.json()


def test_login_unknown_user(client):
    r = client.post("/api/auth/login", json={"username": "nobody", "password": DEMO_PASSWORD})
    assert r.status_code == 401


def test_login_missing_fields_is_422(client):
    assert client.post("/api/auth/login", json={"username": "admin"}).status_code == 422


@pytest.mark.parametrize("role", ROLES)
def test_me_returns_current_user(client, tokens, role):
    r = client.get("/api/auth/me", headers=tokens[role])
    assert r.status_code == 200
    assert r.json()["username"] == role


def test_me_unauthenticated_401(client):
    assert client.get("/api/auth/me").status_code == 401


def test_me_garbage_token_401(client):
    r = client.get("/api/auth/me", headers={"Authorization": "Bearer not.a.jwt"})
    assert r.status_code == 401


def test_me_token_signed_with_other_secret_401(client):
    from jose import jwt
    forged = jwt.encode({"sub": "admin", "role": "admin"}, "some-other-secret", algorithm="HS256")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


@pytest.mark.parametrize("path,body", [
    ("/api/shipments", shipment_payload()),
    ("/api/shipments/1/events", {"event_type": "gate_in", "location": "Somewhere"}),
    ("/api/shipments/1/transfer", {"to_holder": "HDFC Bank Trade Finance"}),
    ("/api/demo/tamper/1", None),
    ("/api/demo/restore/1", None),
])
def test_write_endpoints_require_login(client, path, body):
    r = client.post(path, json=body) if body is not None else client.post(path)
    assert r.status_code == 401


@pytest.mark.parametrize("role", ["port", "consignee"])
def test_create_shipment_forbidden_for_non_shipper_roles(client, tokens, role):
    r = client.post("/api/shipments", json=shipment_payload(), headers=tokens[role])
    assert r.status_code == 403


@pytest.mark.parametrize("role", ["shipper", "carrier", "port", "consignee"])
def test_demo_tamper_is_admin_only(client, tokens, role):
    assert client.post("/api/demo/tamper/1", headers=tokens[role]).status_code == 403
    assert client.post("/api/demo/restore/1", headers=tokens[role]).status_code == 403


def test_organisations_list(client):
    r = client.get("/api/organisations")
    assert r.status_code == 200
    orgs = r.json()
    names = {o["name"] for o in orgs}
    assert set(EXPECTED_ORG.values()) <= names
    assert "HDFC Bank Trade Finance" in names
    wallets = [o["wallet"] for o in orgs]
    assert len(set(wallets)) == len(wallets), "each organisation must have a distinct wallet"

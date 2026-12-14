"""Self-service sign-up, Google sign-in and provider discovery (app/routers/auth_ext.py)."""
import uuid

import pytest

from tests.conftest import shipment_payload
from tests.conftest import admin_auth


def _uid() -> str:
    return uuid.uuid4().hex[:8]


def reg_body(**kw) -> dict:
    u = _uid()
    body = {"full_name": "Test User", "email": f"user{u}@example.com", "password": "s3cret-pass",
            "organisation": f"Test Org {u}", "role": "shipper"}
    body.update(kw)
    return body


def register(client, **kw):
    body = reg_body(**kw)
    return body, client.post("/api/auth/register", json=body)


@pytest.fixture(autouse=True)
def _no_google_client_id(monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)


# --------------------------------------------------------------------------- register
def test_register_success_returns_session(client):
    body, r = register(client, role="carrier")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["token_type"] == "bearer" and d["access_token"].count(".") == 2
    u = d["user"]
    assert u["username"] == body["email"]
    assert u["role"] == "carrier"
    assert u["organisation"] == body["organisation"]
    assert u["wallet"].startswith("0x") and len(u["wallet"]) == 42
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {d['access_token']}"})
    assert me.status_code == 200 and me.json()["username"] == body["email"]


def test_login_by_email_after_register(client):
    body, r = register(client)
    assert r.status_code == 200
    ok = client.post("/api/auth/login", json={"username": body["email"].upper(), "password": body["password"]})
    assert ok.status_code == 200
    assert ok.json()["user"]["organisation"] == body["organisation"]
    bad = client.post("/api/auth/login", json={"username": body["email"], "password": "wrong-password"})
    assert bad.status_code == 401


def test_email_normalised_to_lower_case(client):
    u = _uid()
    _, r = register(client, email=f"  Mixed.Case{u}@Example.COM ")
    assert r.status_code == 200, r.text
    assert r.json()["user"]["username"] == f"mixed.case{u}@example.com"


def test_duplicate_email_409(client):
    body, r = register(client)
    assert r.status_code == 200
    _, r2 = register(client, email=body["email"].upper())  # case-insensitive duplicate, different org
    assert r2.status_code == 409


@pytest.mark.parametrize("org", [
    "Maasvlakte Imports BV", "maasvlakte imports bv", "  KONKAN   Exports  Ltd ", "LogiChain Ops",
    "Meridian Trade Bank", "oceanic lines",
])
def test_seeded_org_names_are_reserved_409(client, org):
    _, r = register(client, organisation=org)
    assert r.status_code == 409, r.text


def test_registered_org_name_taken_case_insensitive_409(client):
    org = f"Acme Shipping {_uid()}"
    _, r = register(client, organisation=org)
    assert r.status_code == 200
    _, r2 = register(client, organisation=org.upper())
    assert r2.status_code == 409


@pytest.mark.parametrize("overrides", [
    {"role": "admin"},
    {"role": "superuser"},
    {"password": "short"},
    {"email": "not-an-email"},
    {"email": "x" * 60 + "@example.com"},
    {"organisation": "A"},
    {"full_name": ""},
])
def test_register_validation_422(client, overrides):
    _, r = register(client, **overrides)
    assert r.status_code == 422, r.text


def test_register_missing_role_422(client):
    body = reg_body()
    body.pop("role")
    assert client.post("/api/auth/register", json=body).status_code == 422


def test_new_shipper_full_ebl_lifecycle(client, carrier_headers):
    body, r = register(client, role="shipper")
    assert r.status_code == 200
    org = body["organisation"]
    hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}

    s = client.post("/api/shipments", json=shipment_payload(consignee="Maasvlakte Imports BV"), headers=hdr)
    assert s.status_code == 200, s.text
    s = s.json()
    assert s["shipper"] == org and s["current_holder"] == org
    sid = s["id"]

    e = client.post(f"/api/shipments/{sid}/events", headers=hdr,
                    json={"event_type": "gate_in", "location": "Nhava Sheva (JNPT)"})
    assert e.status_code == 200 and e.json()["actor"] == org

    # a demo user that is not the holder still cannot move this title
    assert client.post(f"/api/shipments/{sid}/transfer", headers=carrier_headers,
                       json={"to_holder": "Oceanic Lines"}).status_code == 403
    t = client.post(f"/api/shipments/{sid}/transfer", headers=hdr, json={"to_holder": "Meridian Trade Bank"})
    assert t.status_code == 200, t.text
    assert t.json()["from_holder"] == org

    v = client.get(f"/api/shipments/{sid}/verify", headers=admin_auth(client)).json()
    assert v["valid"] is True, v["mismatches"]


def test_new_consignee_cannot_create_shipment(client):
    _, r = register(client, role="consignee")
    hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.post("/api/shipments", json=shipment_payload(), headers=hdr).status_code == 403


# --------------------------------------------------------------------------- google / providers
def test_google_returns_503_without_client_id(client):
    r = client.post("/api/auth/google", json={"credential": "x" * 40})
    assert r.status_code == 503
    assert "GOOGLE_CLIENT_ID" in r.json()["detail"]


def test_google_short_credential_422(client):
    assert client.post("/api/auth/google", json={"credential": "abc"}).status_code == 422


def test_providers_shape_google_disabled(client):
    r = client.get("/api/auth/providers")
    assert r.status_code == 200
    assert r.json() == {"google": False, "google_client_id": None, "facebook": False, "apple": False}


def test_providers_reports_google_when_configured(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "1234-test.apps.googleusercontent.com")
    d = client.get("/api/auth/providers").json()
    assert d["google"] is True and d["google_client_id"] == "1234-test.apps.googleusercontent.com"

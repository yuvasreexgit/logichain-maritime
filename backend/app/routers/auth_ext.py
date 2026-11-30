"""Extended authentication: self-service sign-up, Google sign-in and provider discovery.

Endpoints
---------
* ``POST /api/auth/register``  — create a shipper / carrier / port / consignee account
* ``POST /api/auth/google``    — sign in (or sign up) with a Google ID token from Google Identity Services
* ``GET  /api/auth/providers`` — which sign-in providers this server has enabled

The existing ``POST /api/auth/login`` looks users up by ``username`` (lower-cased). New accounts
store their lower-cased e-mail address as the username, so "Email or username" sign-in works
without touching the original endpoint.

Wallets / blockchain
--------------------
The ledger never reads ``User.wallet_index``: it resolves the *sending* account from the acting
organisation name (``ledger.index_for_org``) and the *holder* address from ``ledger.wallet_for_org``.

* Simulated ledger — organisation names are just strings in the hash chain; any name works.
* Ethereum ledger — an organisation that was not registered on-chain at deploy time maps to
  Hardhat account #0 (the contract admin / "LogiChain Ops" operator). The admin is always a
  participant and may transfer any title, so issue / recordEvent / transferTitle all succeed;
  the eBL holder is the deterministic address ``wallet_for_org(org)``, which is exactly what
  ``verify`` compares against. So new organisations work in both modes with no ledger changes.

We therefore store ``wallet = wallet_for_org(org)`` (the address that will appear on-chain as the
holder of that organisation's eBLs) and ``wallet_index = index_for_org(org)`` (0 = the operator
account that signs on the organisation's behalf — a custodial model, documented here on purpose).

Because title-transfer permissions are checked by organisation *name*, a self-registered user may
not claim the name of an organisation that already exists (e.g. a seeded demo organisation) —
otherwise anyone could sign up as "Maasvlakte Imports BV" and move its Bills of Lading.
"""
from __future__ import annotations

import os
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import create_token, hash_password, user_out
from ..db import get_db
from ..models import User
from ..reference_data import EXTRA_ORGS, USERS
from ..services import ledger

router = APIRouter(prefix="/api")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
SELF_SERVICE_ROLES = ("shipper", "carrier", "port", "consignee")  # never "admin"
CONSUMER_DOMAINS = {
    "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "yahoo.co.in",
    "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "rediffmail.com",
}
MAX_USERNAME = 50  # users.username is String(50)


def google_client_id() -> str:
    return (os.getenv("GOOGLE_CLIENT_ID") or "").strip()


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=1, max_length=100)
    email: str = Field(min_length=3, max_length=MAX_USERNAME)
    password: str = Field(min_length=8, max_length=128)
    organisation: str = Field(min_length=2, max_length=100)
    role: Literal["shipper", "carrier", "port", "consignee"]


class GoogleIn(BaseModel):
    credential: str = Field(min_length=10)


def _session(u: User) -> dict:
    """Same response shape as POST /api/auth/login."""
    return {"access_token": create_token(u), "token_type": "bearer", "user": user_out(u)}


def _reserved_orgs() -> set[str]:
    return {org.lower() for _, _, org, _ in USERS} | {org.lower() for org, _ in EXTRA_ORGS}


def _org_taken(db: Session, org: str) -> bool:
    if org.lower() in _reserved_orgs():
        return True
    return db.query(User).filter(func.lower(User.organisation) == org.lower()).first() is not None


def _new_user(email: str, password_hash: str, role: str, organisation: str) -> User:
    # See module docstring: holder address derived from the org name, signed by the operator account.
    return User(username=email, password_hash=password_hash, role=role, organisation=organisation,
                wallet=ledger.wallet_for_org(organisation), wallet_index=ledger.index_for_org(organisation))


@router.get("/auth/providers", tags=["auth"])
def providers():
    cid = google_client_id()
    return {"google": bool(cid), "google_client_id": cid or None, "facebook": False, "apple": False}


@router.post("/auth/register", tags=["auth"])
def register(body: RegisterIn, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    org = " ".join(body.organisation.split())
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Enter a valid e-mail address")
    if body.role not in SELF_SERVICE_ROLES:  # belt and braces; Literal already enforces this
        raise HTTPException(422, "Invalid role")
    if db.query(User).filter(User.username == email).first():
        raise HTTPException(409, "An account with this e-mail already exists — sign in instead")
    if _org_taken(db, org):
        raise HTTPException(409, f"Organisation \"{org}\" is already registered — choose a different name "
                                 "or ask your LogiChain administrator to add you to it")
    u = _new_user(email, hash_password(body.password), body.role, org)
    db.add(u)
    db.commit()
    db.refresh(u)
    return _session(u)


@router.post("/auth/google", tags=["auth"])
def google_sign_in(body: GoogleIn, db: Session = Depends(get_db)):
    cid = google_client_id()
    if not cid:
        raise HTTPException(503, "Google sign-in isn't configured on this server — set GOOGLE_CLIENT_ID (see README)")
    try:
        from google.auth.transport import requests as g_requests
        from google.oauth2 import id_token
        info = id_token.verify_oauth2_token(body.credential, g_requests.Request(), cid)
    except ValueError as e:
        raise HTTPException(401, f"Invalid Google credential: {e}")
    except Exception as e:  # network trouble fetching Google's certs, etc.
        raise HTTPException(502, f"Could not verify Google credential: {e}")

    email = (info.get("email") or "").strip().lower()
    if not email or not info.get("email_verified", False):
        raise HTTPException(401, "Google account has no verified e-mail address")
    if len(email) > MAX_USERNAME:
        raise HTTPException(422, "E-mail address is too long for a LogiChain account")

    u = db.query(User).filter(User.username == email).first()
    if u is None:
        name = (info.get("name") or email.split("@")[0]).strip()
        domain = email.split("@", 1)[1]
        base = name if domain in CONSUMER_DOMAINS else domain
        org, n = base[:100], 2
        while _org_taken(db, org):  # never silently join an existing organisation
            org = f"{base[:94]} ({n})"
            n += 1
        # Google users get an unusable random password hash; they sign in via Google only.
        u = _new_user(email, hash_password(os.urandom(24).hex()), "shipper", org)
        db.add(u)
        db.commit()
        db.refresh(u)
    return _session(u)

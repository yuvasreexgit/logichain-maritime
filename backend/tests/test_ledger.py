"""Hashing helpers and the hash-chained simulated ledger."""
import re
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.services import ledger

HASH_RE = re.compile(r"^0x[0-9a-f]{64}$")


def _doc(**kw):
    base = dict(ebl_number="LCAI-EBL-2026-0001", container_no="MSCU1234567", cargo="Rice", cargo_type="dry",
                weight_t=21.0, teu=1, shipper="Konkan Exports Ltd", consignee="Maasvlakte Imports BV",
                origin="INNSA", destination="NLRTM", vessel_id=1, temp_setpoint_c=None)
    base.update(kw)
    return SimpleNamespace(**base)


def _event(**kw):
    base = dict(event_type="loaded", location="Nhava Sheva", actor="Oceanic Lines", notes="",
                timestamp=datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc))
    base.update(kw)
    return SimpleNamespace(**base)


# ------------------------------------------------------------------ pure helpers
def test_canonical_json_is_key_order_independent_and_compact():
    a = ledger.canonical({"b": 1, "a": [1, 2], "c": "é"})
    b = ledger.canonical({"c": "é", "a": [1, 2], "b": 1})
    assert a == b == '{"a":[1,2],"b":1,"c":"é"}'


def test_keccak_hex_format_and_known_vector():
    h = ledger.keccak_hex("")
    assert HASH_RE.match(h)
    # Keccak-256 of the empty string (Ethereum convention)
    assert h == "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470"


def test_document_hash_deterministic():
    assert ledger.document_hash(_doc()) == ledger.document_hash(_doc())
    assert HASH_RE.match(ledger.document_hash(_doc()))


def test_document_hash_ignores_float_noise_but_detects_real_changes():
    assert ledger.document_hash(_doc(weight_t=21.0)) == ledger.document_hash(_doc(weight_t=21.0000001))
    assert ledger.document_hash(_doc(weight_t=21.0)) != ledger.document_hash(_doc(weight_t=16.8))
    assert ledger.document_hash(_doc()) != ledger.document_hash(_doc(consignee="Someone Else"))


def test_document_payload_types_normalised():
    p = ledger.document_payload(_doc(teu="2", vessel_id="3", temp_setpoint_c=-18.004))
    assert p["teu"] == 2 and p["vessel_id"] == 3 and p["temp_setpoint_c"] == -18.0


def test_event_hash_naive_and_aware_utc_agree():
    s = _doc()
    aware = _event(timestamp=datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc))
    naive = _event(timestamp=datetime(2026, 7, 1, 12, 0))  # SQLite returns naive datetimes
    ist = _event(timestamp=datetime(2026, 7, 1, 17, 30, tzinfo=timezone(timedelta(hours=5, minutes=30))))
    assert ledger.event_hash(s, aware) == ledger.event_hash(s, naive) == ledger.event_hash(s, ist)


def test_event_hash_sensitive_to_fields():
    s = _doc()
    base = ledger.event_hash(s, _event())
    assert base != ledger.event_hash(s, _event(location="Rotterdam"))
    assert base != ledger.event_hash(s, _event(timestamp=datetime(2026, 7, 1, 12, 0, 1, tzinfo=timezone.utc)))
    assert ledger.event_hash(s, _event(notes=None)) == ledger.event_hash(s, _event(notes=""))


def test_as_utc_and_iso():
    naive = datetime(2026, 1, 2, 3, 4, 5)
    assert ledger.as_utc(naive).tzinfo == timezone.utc
    ist = datetime(2026, 1, 2, 8, 34, 5, tzinfo=timezone(timedelta(hours=5, minutes=30)))
    assert ledger.as_utc(ist) == datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
    assert ledger.iso(naive) == "2026-01-02T03:04:05Z"
    assert ledger.iso(ist) == "2026-01-02T03:04:05Z"
    assert ledger.iso(None) is None


def test_wallet_for_org():
    known = ledger.wallet_for_org("Konkan Exports Ltd")
    assert known.startswith("0x") and len(known) == 42
    unknown = ledger.wallet_for_org("Unregistered Trader Pvt Ltd")
    assert unknown == ledger.wallet_for_org("Unregistered Trader Pvt Ltd")  # deterministic
    assert unknown != known


# ------------------------------------------------------------------ simulated ledger
def test_ledger_is_simulated(client):
    assert ledger.get_ledger().mode == "simulated"


def test_blockchain_status(client):
    st = client.get("/api/blockchain/status").json()
    assert st["mode"] == "simulated"
    assert st["connected"] is True
    assert st["contract_address"] is None
    assert st["integrity_ok"] is True
    assert st["tx_count"] > 0 and st["block_number"] >= st["tx_count"] - 1


def test_ledger_endpoint_shape_and_hash_chain(client, new_shipment):
    new_shipment()  # guarantee a fresh MINT at the head
    rows = client.get("/api/blockchain/ledger?limit=20").json()
    assert 1 <= len(rows) <= 20
    assert rows[0]["action"] == "MINT"
    for r in rows:
        assert set(r) >= {"tx_hash", "block_number", "action", "ebl_number", "actor", "summary", "timestamp",
                          "payload_hash", "prev_hash"}
        assert r["action"] in {"MINT", "EVENT", "TRANSFER"}
        assert HASH_RE.match(r["tx_hash"]) and HASH_RE.match(r["prev_hash"])
        assert r["timestamp"].endswith("Z")
    # newest first; each block links to the previous one
    for newer, older in zip(rows, rows[1:]):
        assert newer["prev_hash"] == older["tx_hash"]
        assert newer["block_number"] == older["block_number"] + 1


def test_ledger_limit_validation(client):
    assert len(client.get("/api/blockchain/ledger?limit=3").json()) == 3
    assert client.get("/api/blockchain/ledger?limit=0").status_code == 422
    assert client.get("/api/blockchain/ledger?limit=501").status_code == 422


def test_genesis_block_points_to_zero_hash(client):
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import LedgerTx
    with SessionLocal() as db:
        first = db.scalars(select(LedgerTx).where(LedgerTx.contract == "simulated").order_by(LedgerTx.id)).first()
        assert first.prev_hash == "0x" + "0" * 64
        assert first.block_number == 1


def test_chain_integrity_detects_broken_link(client):
    """Rewriting a block's prev_hash must break integrity (and is restored afterwards)."""
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import LedgerTx
    L = ledger.get_ledger()
    with SessionLocal() as db:
        assert L.chain_integrity(db) is True
        row = db.scalars(select(LedgerTx).where(LedgerTx.contract == "simulated").order_by(LedgerTx.id)
                         .offset(3).limit(1)).first()
        original = row.prev_hash
        try:
            row.prev_hash = "0x" + "f" * 64
            db.commit()
            assert L.chain_integrity(db) is False
            assert client.get("/api/blockchain/status").json()["integrity_ok"] is False
        finally:
            row.prev_hash = original
            db.commit()
        assert L.chain_integrity(db) is True


def test_onchain_record_matches_db(client, new_shipment, carrier_headers):
    from app.db import SessionLocal
    from app.models import Shipment
    s = new_shipment()
    client.post(f"/api/shipments/{s['id']}/events", headers=carrier_headers,
                json={"event_type": "gate_in", "location": "Nhava Sheva (JNPT)"})
    with SessionLocal() as db:
        ship = db.get(Shipment, s["id"])
        rec = ledger.get_ledger().onchain_record(db, ship)
        assert rec["doc_hash"] == ship.doc_hash == ledger.document_hash(ship)
        assert rec["event_hashes"] == [e.data_hash for e in ship.events]


@pytest.mark.parametrize("bad", ["2026-07-01T12:00:00", "2026-07-01T17:30:00+05:30"])
def test_iso_round_trip(bad):
    dt = datetime.fromisoformat(bad)
    out = ledger.iso(dt)
    assert out.endswith("Z")
    assert datetime.fromisoformat(out.replace("Z", "+00:00")) == ledger.as_utc(dt)

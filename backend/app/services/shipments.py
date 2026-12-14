"""Shipment / eBL business logic shared by the API and the seeder."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import CustodyEvent, Shipment, TitleTransfer
from ..reference_data import PORT_INDEX, SHIPMENT_STATUSES
from . import ledger


def next_ebl_number(db: Session) -> str:
    n = (db.scalar(select(func.count(Shipment.id))) or 0) + 1
    year = datetime.now(timezone.utc).year
    while True:
        num = f"LCAI-EBL-{year}-{n:04d}"
        if not db.scalar(select(Shipment.id).where(Shipment.ebl_number == num)):
            return num
        n += 1


def create_shipment(db: Session, *, shipper: str, container_no: str, cargo: str, cargo_type: str, weight_t: float,
                    teu: int, consignee: str, vessel_id: int, origin: str, destination: str,
                    temp_setpoint_c: float | None = None, created_at: datetime | None = None,
                    ebl_number: str | None = None, anchor: bool = True) -> Shipment:
    if origin not in PORT_INDEX or destination not in PORT_INDEX:
        raise ValueError("Unknown port code")
    if origin == destination:
        raise ValueError("Origin and destination must differ")
    s = Shipment(ebl_number=ebl_number or next_ebl_number(db), container_no=container_no.upper(), cargo=cargo,
                 cargo_type=cargo_type, weight_t=weight_t, teu=teu, shipper=shipper, consignee=consignee,
                 current_holder=shipper, vessel_id=vessel_id, origin=origin, destination=destination,
                 status="booked", temp_setpoint_c=temp_setpoint_c if cargo_type == "reefer" else None,
                 created_at=created_at or datetime.now(timezone.utc).replace(microsecond=0))
    db.add(s)
    db.flush()
    s.doc_hash = ledger.document_hash(s)
    if anchor:
        with ledger.lock():
            L = ledger.ready(db)
            tx, _block, token = L.issue(db, s, shipper)
            s.token_id, s.chain_tx, s.chain_contract = token, tx, L.contract_key
    return s


def status_move_allowed(current: str | None, new: str) -> bool:
    """Custody status only moves forward (same as the smart contract). One exception: a ship leaves a
    transshipment port and is in transit again."""
    if current not in SHIPMENT_STATUSES:
        return True
    a, b = SHIPMENT_STATUSES.index(current), SHIPMENT_STATUSES.index(new)
    return b >= a or (current == "transshipment" and new == "in_transit")


def add_event(db: Session, s: Shipment, *, event_type: str, location: str, actor: str, notes: str = "",
              timestamp: datetime | None = None, anchor: bool = True) -> CustodyEvent:
    if event_type not in SHIPMENT_STATUSES:
        raise ValueError(f"event_type must be one of {SHIPMENT_STATUSES}")
    if s.status == "delivered":
        raise ValueError("Shipment already delivered — eBL is closed")
    if not status_move_allowed(s.status, event_type):
        raise ValueError(f"Status cannot go back from {s.status} to {event_type}")
    e = CustodyEvent(shipment_id=s.id, event_type=event_type, location=location, actor=actor, notes=notes or "",
                     timestamp=(timestamp or datetime.now(timezone.utc)).replace(microsecond=0))
    db.add(e)
    s.events.append(e)
    e.data_hash = ledger.event_hash(s, e)
    if anchor:
        with ledger.lock():
            L = ledger.ready(db)
            e.tx_hash, e.block_number = L.record_event(db, s, e)
    s.status = event_type
    return e


def transfer_title(db: Session, s: Shipment, *, to_holder: str, actor: str,
                   timestamp: datetime | None = None, anchor: bool = True) -> TitleTransfer:
    if s.status == "delivered":
        raise ValueError("Shipment already delivered — eBL is closed")
    if to_holder == s.current_holder:
        raise ValueError("New holder is already the current holder")
    t = TitleTransfer(shipment_id=s.id, from_holder=s.current_holder, to_holder=to_holder,
                      timestamp=(timestamp or datetime.now(timezone.utc)).replace(microsecond=0))
    db.add(t)
    s.transfers.append(t)
    if anchor:
        with ledger.lock():
            L = ledger.ready(db)
            t.tx_hash, t.block_number = L.transfer(db, s, s.current_holder, to_holder, actor)
    s.current_holder = to_holder
    return t


def verify(db: Session, s: Shipment) -> dict:
    L = ledger.get_ledger()
    rec = L.onchain_record(db, s) if s.chain_contract == L.contract_key else None
    mismatches = []
    if rec is None:
        return {"valid": False, "doc_hash_match": False, "events_checked": 0, "events_valid": 0,
                "mismatches": ["Shipment not found on the current ledger"], "chain_mode": L.mode,
                "computed_doc_hash": ledger.document_hash(s), "onchain_doc_hash": None}
    computed = ledger.document_hash(s)
    doc_ok = computed == rec["doc_hash"]
    if not doc_ok:
        mismatches.append("Bill of Lading document fields differ from the on-chain hash (possible tampering)")
    events_valid = 0
    chain_hashes = rec["event_hashes"]
    for i, e in enumerate(s.events):
        h = ledger.event_hash(s, e)
        if i < len(chain_hashes) and chain_hashes[i] == h:
            events_valid += 1
        else:
            mismatches.append(f"Custody event #{i + 1} ({e.event_type} @ {e.location}) does not match the chain")
    if len(chain_hashes) != len(s.events):
        mismatches.append(f"Event count differs: DB {len(s.events)} vs chain {len(chain_hashes)}")
    if rec.get("holder") and rec["holder"] != ledger.wallet_for_org(s.current_holder):
        mismatches.append("Current title holder differs from the on-chain owner")
    if not L.chain_integrity(db):
        mismatches.append("Ledger hash-chain integrity check failed")
    return {"valid": not mismatches, "doc_hash_match": doc_ok, "events_checked": len(s.events),
            "events_valid": events_valid, "mismatches": mismatches, "chain_mode": L.mode,
            "computed_doc_hash": computed, "onchain_doc_hash": rec["doc_hash"]}

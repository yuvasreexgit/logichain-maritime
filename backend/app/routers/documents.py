"""Public eBL tracking + Bill of Lading PDF documents anchored on the ledger.

* ``GET /api/track/{ebl}`` is public (no auth) and returns only non-sensitive fields.
* PDF uploads are hashed with Keccak-256; the hash is written into the ``notes`` of a
  ``document_uploaded`` custody event, so it is bound into that event's data hash and anchored
  on-chain like every other custody event. On Ethereum the event is recorded with the
  shipment's *current* status code (the contract only knows lifecycle statuses 0..7), so the
  on-chain status is unchanged; the ``document_uploaded`` label lives in the hashed payload.
"""
from __future__ import annotations

import os
import re
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import config
from ..auth import current_user
from ..db import get_db
from ..models import CustodyEvent, Shipment, ShipmentDocument, User
from ..reference_data import PORT_INDEX, SHIPMENT_STATUSES
from ..services import fleet, ledger
from ..services import shipments as svc
from ..services.ledger import iso

router = APIRouter(prefix="/api")

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", config.BACKEND_DIR / "uploads"))
MAX_BYTES = 10 * 1024 * 1024
DOC_EVENT = "document_uploaded"
_HASH_RE = re.compile(r"^0x[0-9a-f]{64}$")
_EBL_RE = re.compile(r"^[A-Z0-9-]{1,40}$")


# --------------------------------------------------------------------------- helpers
def _keccak_bytes(data: bytes) -> str:
    return "0x" + ledger.Web3.keccak(data).hex().removeprefix("0x")


def _get_ship(db: Session, sid: int) -> Shipment:
    s = db.get(Shipment, sid)
    if not s:
        raise HTTPException(404, "Shipment not found")
    return s


def _short(h: str | None) -> str | None:
    return f"{h[:10]}…{h[-6:]}" if h else None


def _sanitise(name: str | None) -> str:
    base = Path((name or "").replace("\\", "/")).name
    base = re.sub(r"[^A-Za-z0-9._ -]", "_", base).strip(" .") or "bill-of-lading.pdf"
    if not base.lower().endswith(".pdf"):
        base += ".pdf"
    return base[-120:]


def _file_path(s: Shipment, file_hash: str) -> Path:
    if not _EBL_RE.match(s.ebl_number) or not _HASH_RE.match(file_hash):
        raise HTTPException(500, "Invalid storage key")
    return UPLOAD_DIR / s.ebl_number / f"{file_hash[2:]}.pdf"


async def _read_pdf(file: UploadFile) -> bytes:
    if (file.content_type or "").lower() not in ("application/pdf", "application/x-pdf"):
        raise HTTPException(415, "Only PDF files are accepted")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File exceeds 10 MB")
    if not data.startswith(b"%PDF"):
        raise HTTPException(415, "File is not a valid PDF (missing %PDF header)")
    return data


def _doc_out(d: ShipmentDocument) -> dict:
    return {"id": d.id, "shipment_id": d.shipment_id, "version": d.version, "filename": d.filename, "size": d.size,
            "file_hash": d.file_hash, "uploaded_by": d.uploaded_by, "uploaded_at": iso(d.uploaded_at),
            "event_id": d.event_id, "tx_hash": d.tx_hash, "block_number": d.block_number}


def _anchored_file_hash(e: CustodyEvent | None) -> str | None:
    m = re.search(r"file_hash=(0x[0-9a-f]{64})", (e.notes if e else "") or "")
    return m.group(1) if m else None


def _event_on_chain(db: Session, s: Shipment, e: CustodyEvent | None) -> bool:
    """True when the event's recomputed data hash is among the shipment's on-chain custody hashes."""
    if e is None:
        return False
    L = ledger.get_ledger()
    if s.chain_contract != L.contract_key:
        return False
    rec = L.onchain_record(db, s)
    return bool(rec) and ledger.event_hash(s, e) in rec["event_hashes"]


def _record_doc_event(db: Session, s: Shipment, e: CustodyEvent):
    """Anchor the document event without changing the shipment's lifecycle status."""
    L = ledger.ready(db)
    if L.mode == "ethereum":
        status = SHIPMENT_STATUSES.index(s.status) if s.status in SHIPMENT_STATUSES else 0
        rc = L._send(L.contract.functions.recordEvent(s.token_id, status, bytes.fromhex(e.data_hash[2:]),
                                                      e.location[:64]), e.actor)
        tx = L._h(rc)
        L._mirror(db, tx, rc.blockNumber, "EVENT", s.ebl_number, e.actor, f"{e.event_type} @ {e.location}",
                  e.data_hash)
        return tx, rc.blockNumber
    return L.record_event(db, s, e)


# --------------------------------------------------------------------------- public tracking
@router.get("/track/{ebl_number}", tags=["tracking"])
def track(ebl_number: str, db: Session = Depends(get_db)):
    key = ebl_number.strip().upper()
    s = db.scalars(select(Shipment).where(func.upper(Shipment.ebl_number) == key)).first()
    if not s:
        raise HTTPException(404, "No shipment found for this eBL number")
    o, d = PORT_INDEX[s.origin], PORT_INDEX[s.destination]
    voyage = None
    if s.vessel:
        st = fleet.fleet_states([s.vessel])[0]
        same_leg = st["origin"] == s.origin and st["destination"] == s.destination
        if s.status == "delivered":
            progress = 1.0
        elif s.status in ("booked", "gate_in", "loaded") and not same_leg:
            progress = 0.0
        else:
            progress = st["progress"] if same_leg else None
        voyage = {"progress": progress, "vessel_status": st["status"],
                  "position": {"lat": st["lat"], "lon": st["lon"]} if same_leg else None,
                  "eta": st.get("eta_predicted") if same_leg else None,
                  "eta_scheduled": st.get("eta_scheduled") if same_leg else None}
    v = svc.verify(db, s)
    return {
        "ebl_number": s.ebl_number, "status": s.status, "cargo_type": s.cargo_type,
        "origin": {"code": s.origin, "name": o[1], "lat": o[3], "lon": o[4]} if len(o) > 4 else {"code": s.origin, "name": o[1]},
        "destination": {"code": s.destination, "name": d[1], "lat": d[3], "lon": d[4]} if len(d) > 4 else {"code": s.destination, "name": d[1]},
        "vessel_name": s.vessel.name if s.vessel else None, "voyage": voyage,
        "current_holder": s.current_holder,
        "timeline": [{"event_type": e.event_type, "location": e.location, "timestamp": iso(e.timestamp),
                      "block_number": e.block_number, "tx_short": _short(e.tx_hash)} for e in s.events],
        "verification": {"valid": v["valid"], "events_checked": v["events_checked"],
                         "events_valid": v["events_valid"], "chain_mode": v["chain_mode"]},
    }


# --------------------------------------------------------------------------- documents
@router.post("/shipments/{sid}/document", tags=["documents"])
async def upload_document(sid: int, file: UploadFile = File(...), db: Session = Depends(get_db),
                          user: User = Depends(current_user)):
    s = _get_ship(db, sid)
    if user.role != "admin" and user.organisation not in (s.shipper, s.current_holder):
        raise HTTPException(403, "Only the shipper, the current holder or an admin can upload the B/L document")
    if s.status == "delivered":
        raise HTTPException(400, "Shipment already delivered — eBL is closed")
    data = await _read_pdf(file)
    file_hash = _keccak_bytes(data)
    name = _sanitise(file.filename)
    path = _file_path(s, file_hash)
    version = (db.scalar(select(func.count(ShipmentDocument.id)).where(ShipmentDocument.shipment_id == s.id)) or 0) + 1
    try:
        e = CustodyEvent(shipment_id=s.id, event_type=DOC_EVENT, location="eBL document registry",
                         actor=user.organisation, notes=f"B/L v{version} {name} file_hash={file_hash}",
                         timestamp=datetime.now(timezone.utc).replace(microsecond=0))
        db.add(e)
        s.events.append(e)
        e.data_hash = ledger.event_hash(s, e)
        with ledger.lock():
            e.tx_hash, e.block_number = _record_doc_event(db, s, e)
        db.flush()
        doc = ShipmentDocument(shipment_id=s.id, version=version, filename=name, size=len(data), file_hash=file_hash,
                               uploaded_by=user.organisation, event_id=e.id, tx_hash=e.tx_hash,
                               block_number=e.block_number)
        db.add(doc)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception as ex:
        db.rollback()
        raise HTTPException(503, f"Blockchain write failed: {ex}")
    return _doc_out(doc)


@router.get("/shipments/{sid}/documents", tags=["documents"])
def list_documents(sid: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    s = _get_ship(db, sid)
    docs = db.scalars(select(ShipmentDocument).where(ShipmentDocument.shipment_id == s.id)
                      .order_by(ShipmentDocument.id.desc())).all()
    return [_doc_out(d) for d in docs]


def _get_doc(db: Session, s: Shipment, doc_id: int) -> ShipmentDocument:
    d = db.get(ShipmentDocument, doc_id)
    if not d or d.shipment_id != s.id:
        raise HTTPException(404, "Document not found")
    return d


@router.get("/shipments/{sid}/documents/{doc_id}/download", tags=["documents"])
def download_document(sid: int, doc_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    s = _get_ship(db, sid)
    d = _get_doc(db, s, doc_id)
    path = _file_path(s, d.file_hash)
    if not path.is_file():
        raise HTTPException(410, "Stored file is missing")
    return FileResponse(path, media_type="application/pdf", filename=d.filename)


@router.get("/shipments/{sid}/documents/{doc_id}/verify", tags=["documents"])
def verify_document(sid: int, doc_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    s = _get_ship(db, sid)
    d = _get_doc(db, s, doc_id)
    path = _file_path(s, d.file_hash)
    current = _keccak_bytes(path.read_bytes()) if path.is_file() else None
    e = db.get(CustodyEvent, d.event_id) if d.event_id else None
    anchored = _anchored_file_hash(e)
    on_chain = _event_on_chain(db, s, e)
    valid = current is not None and current == d.file_hash == anchored and on_chain
    return {"valid": valid, "file_hash": current, "recorded_hash": d.file_hash, "anchored_hash": anchored,
            "anchored_on_chain": on_chain, "file_present": current is not None,
            "tx_hash": d.tx_hash, "block_number": d.block_number}


@router.post("/shipments/{sid}/documents/check", tags=["documents"])
async def check_document(sid: int, file: UploadFile = File(...), db: Session = Depends(get_db),
                         user: User = Depends(current_user)):
    s = _get_ship(db, sid)
    data = await _read_pdf(file)
    h = _keccak_bytes(data)
    for d in db.scalars(select(ShipmentDocument).where(ShipmentDocument.shipment_id == s.id,
                                                       ShipmentDocument.file_hash == h)).all():
        e = db.get(CustodyEvent, d.event_id) if d.event_id else None
        if _anchored_file_hash(e) == h and _event_on_chain(db, s, e):
            return {"authentic": True, "file_hash": h, "matched_version": d.version, "document_id": d.id,
                    "tx_hash": d.tx_hash, "block_number": d.block_number}
    return {"authentic": False, "file_hash": h, "matched_version": None, "document_id": None,
            "tx_hash": None, "block_number": None}

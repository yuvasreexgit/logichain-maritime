"""All REST endpoints (see docs/API.md for the contract)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import create_token, current_user, require_roles, user_out, verify_password
from ..db import get_db
from ..models import LedgerTx, Shipment, User, Vessel
from ..reference_data import EXTRA_ORGS, PORT_INDEX, USERS
from ..schemas import EventIn, LoginIn, MultiStopIn, OptimizeIn, PredictIn, ShipmentIn, TransferIn
from ..services import demand, eta_model, fleet, ledger, routing
from ..services import shipments as svc
from ..services.ledger import iso

router = APIRouter(prefix="/api")


def _bad(e: Exception):
    raise HTTPException(400, str(e))


# --------------------------------------------------------------------------- serializers
def ship_out(s: Shipment, vstate: dict | None = None) -> dict:
    return {
        "id": s.id, "ebl_number": s.ebl_number, "token_id": s.token_id, "container_no": s.container_no,
        "cargo": s.cargo, "cargo_type": s.cargo_type, "weight_t": s.weight_t, "teu": s.teu, "shipper": s.shipper,
        "consignee": s.consignee, "current_holder": s.current_holder, "vessel_id": s.vessel_id,
        "vessel_name": s.vessel.name if s.vessel else None, "origin": s.origin, "destination": s.destination,
        "origin_name": PORT_INDEX[s.origin][1], "destination_name": PORT_INDEX[s.destination][1],
        "status": s.status, "temp_setpoint_c": s.temp_setpoint_c, "created_at": iso(s.created_at),
        "eta_predicted": vstate.get("eta_predicted") if vstate and vstate.get("destination") == s.destination else None,
        "doc_hash": s.doc_hash, "chain_tx": s.chain_tx,
    }


def event_out(e) -> dict:
    return {"id": e.id, "event_type": e.event_type, "location": e.location, "actor": e.actor, "notes": e.notes,
            "timestamp": iso(e.timestamp), "data_hash": e.data_hash, "tx_hash": e.tx_hash, "block_number": e.block_number}


def _states(db: Session, with_route=False):
    return fleet.fleet_states(db.scalars(select(Vessel).order_by(Vessel.id)).all(), with_route)


# --------------------------------------------------------------------------- auth
@router.post("/auth/login", tags=["auth"])
def login(body: LoginIn, db: Session = Depends(get_db)):
    u = db.query(User).filter(User.username == body.username.strip().lower()).first()
    if not u or not verify_password(body.password, u.password_hash):
        raise HTTPException(401, "Invalid username or password")
    return {"access_token": create_token(u), "token_type": "bearer", "user": user_out(u)}


@router.get("/auth/me", tags=["auth"])
def me(user: User = Depends(current_user)):
    return user_out(user)


@router.get("/organisations", tags=["auth"])
def organisations():
    orgs = [{"name": org, "role": role, "wallet": ledger.wallet_for_org(org)} for _, role, org, _ in USERS]
    orgs += [{"name": org, "role": "party", "wallet": ledger.wallet_for_org(org)} for org, _ in EXTRA_ORGS]
    return orgs


# --------------------------------------------------------------------------- dashboard
def _alerts(db: Session, states) -> list[dict]:
    out = []
    for s in states:
        if s["delay_risk"] in ("high", "medium") and s["status"] != "at_port":
            out.append({"id": f"delay-{s['id']}", "severity": s["delay_risk"], "type": "delay",
                        "title": f"{s['name']}: predicted delay {s['predicted_delay_h']:.0f} h",
                        "message": f"{s['origin_name']} → {s['destination_name']}. Revised ETA {s['eta_predicted'][:16].replace('T', ' ')} UTC.",
                        "vessel_id": s["id"], "shipment_id": None, "created_at": s["departed_at"]})
        if s["weather_severity"] >= 0.6 and s["status"] == "underway":
            out.append({"id": f"wx-{s['id']}", "severity": "medium", "type": "weather",
                        "title": f"Heavy weather near {s['name']}",
                        "message": f"Weather severity {s['weather_severity']:.2f} at {s['lat']:.1f}, {s['lon']:.1f}. Consider weather routing.",
                        "vessel_id": s["id"], "shipment_id": None, "created_at": s["departed_at"]})
    for p in fleet.live_ports():
        if p["congestion_index"] >= 0.6:
            out.append({"id": f"port-{p['code']}", "severity": "medium", "type": "congestion",
                        "title": f"Congestion at {p['name']}",
                        "message": f"Congestion index {p['congestion_index']:.2f}, average berth wait {p['avg_wait_h']:.0f} h.",
                        "vessel_id": None, "shipment_id": None, "created_at": None})
    for s in db.scalars(select(Shipment).where(Shipment.cargo_type == "reefer")).all():
        bad = [t for t in s.temperatures if s.temp_setpoint_c is not None and abs(t.temp_c - s.temp_setpoint_c) > 2.5]
        if bad:
            worst = max(bad, key=lambda t: abs(t.temp_c - s.temp_setpoint_c))
            out.append({"id": f"temp-{s.id}", "severity": "high", "type": "temperature",
                        "title": f"Temperature excursion: {s.cargo} ({s.container_no})",
                        "message": f"Peaked at {worst.temp_c:.1f} °C vs setpoint {s.temp_setpoint_c:.1f} °C on {iso(worst.ts)[:16].replace('T', ' ')} UTC. Cold-chain claim evidence on-chain.",
                        "vessel_id": s.vessel_id, "shipment_id": s.id, "created_at": iso(worst.ts)})
    rank = {"high": 0, "medium": 1, "low": 2}
    return sorted(out, key=lambda a: rank[a["severity"]])


@router.get("/dashboard/kpis", tags=["dashboard"])
def kpis(db: Session = Depends(get_db)):
    states = _states(db)
    moving = [s for s in states if s["status"] != "at_port"]
    ships = db.scalars(select(Shipment)).all()
    delays = [s["predicted_delay_h"] for s in moving] or [0]
    return {
        "active_vessels": len(moving), "total_vessels": len(states),
        "shipments_in_transit": sum(1 for s in ships if s.status != "delivered"),
        "avg_predicted_delay_h": round(sum(delays) / len(delays), 1),
        "on_time_rate": round(sum(1 for d in delays if d < 24) / len(delays), 3),
        "co2_tonnes_30d": fleet.co2_30d(moving),
        "ebls_issued": sum(1 for s in ships if s.token_id),
        "teu_in_transit": int(sum(s["teu_capacity"] * 0.82 for s in moving)),
        "alerts_open": len(_alerts(db, states)),
        "chain_mode": ledger.get_ledger().mode,
    }


@router.get("/alerts", tags=["dashboard"])
def alerts(db: Session = Depends(get_db)):
    return _alerts(db, _states(db))


# --------------------------------------------------------------------------- ports & vessels
@router.get("/ports", tags=["fleet"])
def ports():
    return fleet.live_ports()


@router.get("/vessels", tags=["fleet"])
def vessels(db: Session = Depends(get_db)):
    return _states(db)


@router.get("/vessels/{vid}", tags=["fleet"])
def vessel(vid: int, db: Session = Depends(get_db)):
    v = db.get(Vessel, vid)
    if not v:
        raise HTTPException(404, "Vessel not found")
    st = fleet.fleet_states([v], with_route=True)[0]
    st["shipments"] = [ship_out(s, st) for s in db.scalars(select(Shipment).where(Shipment.vessel_id == vid)).all()]
    return st


# --------------------------------------------------------------------------- shipments / eBL
def _get_ship(db, sid) -> Shipment:
    s = db.get(Shipment, sid)
    if not s:
        raise HTTPException(404, "Shipment not found")
    return s


@router.get("/shipments", tags=["shipments"])
def list_shipments(db: Session = Depends(get_db), user: User = Depends(current_user)):
    states = {s["id"]: s for s in _states(db)}
    return [ship_out(s, states.get(s.vessel_id)) for s in db.scalars(select(Shipment).order_by(Shipment.id.desc())).all()]


@router.get("/shipments/{sid}", tags=["shipments"])
def get_shipment(sid: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    s = _get_ship(db, sid)
    st = fleet.fleet_states([s.vessel])[0] if s.vessel else None
    out = ship_out(s, st)
    out["events"] = [event_out(e) for e in s.events]
    out["transfers"] = [{"from_holder": t.from_holder, "to_holder": t.to_holder, "timestamp": iso(t.timestamp),
                         "tx_hash": t.tx_hash, "block_number": t.block_number} for t in s.transfers]
    out["temperature"] = [{"ts": iso(t.ts), "temp_c": t.temp_c} for t in s.temperatures]
    return out


@router.post("/shipments", tags=["shipments"])
def create_shipment(body: ShipmentIn, db: Session = Depends(get_db),
                    user: User = Depends(require_roles("shipper", "carrier"))):
    if not db.get(Vessel, body.vessel_id):
        raise HTTPException(400, "Unknown vessel")
    if body.cargo_type == "reefer" and body.temp_setpoint_c is None:
        raise HTTPException(400, "Reefer cargo requires a temperature setpoint")
    try:
        s = svc.create_shipment(db, shipper=user.organisation, **body.model_dump())
        db.commit()
    except ValueError as e:
        db.rollback()
        _bad(e)
    except Exception as e:
        db.rollback()
        raise HTTPException(503, f"Blockchain write failed: {e}")
    return ship_out(s)


@router.post("/shipments/{sid}/events", tags=["shipments"])
def record_event(sid: int, body: EventIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    s = _get_ship(db, sid)
    try:
        e = svc.add_event(db, s, event_type=body.event_type, location=body.location, actor=user.organisation,
                          notes=body.notes or "")
        db.commit()
    except ValueError as ex:
        db.rollback()
        _bad(ex)
    except Exception as ex:
        db.rollback()
        raise HTTPException(503, f"Blockchain write failed: {ex}")
    return event_out(e)


@router.post("/shipments/{sid}/transfer", tags=["shipments"])
def transfer(sid: int, body: TransferIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    s = _get_ship(db, sid)
    if user.role != "admin" and user.organisation != s.current_holder:
        raise HTTPException(403, f"Only the current holder ({s.current_holder}) can transfer title")
    try:
        t = svc.transfer_title(db, s, to_holder=body.to_holder.strip(), actor=user.organisation)
        db.commit()
    except ValueError as ex:
        db.rollback()
        _bad(ex)
    except Exception as ex:
        db.rollback()
        raise HTTPException(503, f"Blockchain write failed: {ex}")
    return {"from_holder": t.from_holder, "to_holder": t.to_holder, "timestamp": iso(t.timestamp),
            "tx_hash": t.tx_hash, "block_number": t.block_number}


@router.get("/shipments/{sid}/verify", tags=["shipments"])
def verify(sid: int, db: Session = Depends(get_db)):
    return svc.verify(db, _get_ship(db, sid))


# Demo helpers for the viva: tamper with the off-chain DB record and watch verification fail.
@router.post("/demo/tamper/{sid}", tags=["demo"])
def tamper(sid: int, db: Session = Depends(get_db), user: User = Depends(require_roles("admin"))):
    s = _get_ship(db, sid)
    s.weight_t = round(s.weight_t * 0.8, 1)  # e.g. someone under-declares weight in the database
    db.commit()
    return {"tampered": True, "field": "weight_t", "new_value": s.weight_t}


@router.post("/demo/restore/{sid}", tags=["demo"])
def restore(sid: int, db: Session = Depends(get_db), user: User = Depends(require_roles("admin"))):
    s = _get_ship(db, sid)
    # Tampering rounded the weight, so x/0.8 is not an exact inverse. Recover the original by searching the
    # values around it for the one whose Keccak hash matches the fingerprint anchored on-chain.
    guess = s.weight_t / 0.8
    s.weight_t = round(guess, 1)
    for step in range(-100, 101):
        cand = round(guess + step / 1000, 3)
        s.weight_t = cand
        if ledger.document_hash(s) == s.doc_hash:
            break
    else:
        s.weight_t = round(guess, 1)
    db.commit()
    return {"restored": True, "field": "weight_t", "new_value": s.weight_t, "valid": svc.verify(db, s)["valid"]}


# --------------------------------------------------------------------------- AI: delay prediction
@router.post("/predict/delay", tags=["ai"])
def predict_delay(body: PredictIn):
    try:
        return eta_model.predict(**body.model_dump())
    except ValueError as e:
        _bad(e)


@router.get("/predict/model-info", tags=["ai"])
def model_info():
    return eta_model.model_info()


@router.get("/predict/real-validation", tags=["ai"])
def real_validation():
    """Results of the same XGBoost approach trained and tested on real AIS ship-tracking data (ml/ais_real.py)."""
    import json
    from ..config import MODEL_DIR
    f = MODEL_DIR / "eta_real_meta.json"
    if not f.exists():
        raise HTTPException(404, "Real-data validation has not been run yet (python -m ml.ais_real all)")
    return json.loads(f.read_text(encoding="utf-8"))


# --------------------------------------------------------------------------- optimization
@router.post("/routes/optimize", tags=["optimization"])
def optimize(body: OptimizeIn):
    try:
        return routing.optimize(**body.model_dump())
    except ValueError as e:
        _bad(e)


@router.post("/routes/multi-stop", tags=["optimization"])
def multi_stop(body: MultiStopIn):
    try:
        return routing.multi_stop(body.ports, body.start, body.return_to_start)
    except ValueError as e:
        _bad(e)


# --------------------------------------------------------------------------- forecasting
@router.get("/forecast/lanes", tags=["ai"])
def lanes():
    return demand.lanes()


@router.get("/forecast/demand", tags=["ai"])
def forecast(lane: str = Query("CNSHA-NLRTM"), weeks: int = Query(12, ge=1, le=26)):
    try:
        return demand.forecast(lane, weeks)
    except ValueError as e:
        _bad(e)


# --------------------------------------------------------------------------- blockchain
@router.get("/blockchain/status", tags=["blockchain"])
def chain_status(db: Session = Depends(get_db)):
    L = ledger.get_ledger()
    return {"mode": L.mode, "network": L.network, "contract_address": L.contract_address,
            "block_number": L.block_number(db), "connected": L.connected(),
            "tx_count": db.query(LedgerTx).filter(LedgerTx.contract == L.contract_key).count(),
            "integrity_ok": L.chain_integrity(db)}


@router.get("/blockchain/ledger", tags=["blockchain"])
def chain_ledger(limit: int = Query(50, ge=1, le=500), db: Session = Depends(get_db)):
    L = ledger.get_ledger()
    rows = db.scalars(select(LedgerTx).where(LedgerTx.contract == L.contract_key)
                      .order_by(LedgerTx.id.desc()).limit(limit)).all()
    return [{"tx_hash": r.tx_hash, "block_number": r.block_number, "action": r.action, "ebl_number": r.ebl_number,
             "actor": r.actor, "summary": r.summary, "timestamp": iso(r.timestamp), "payload_hash": r.payload_hash,
             "prev_hash": r.prev_hash} for r in rows]

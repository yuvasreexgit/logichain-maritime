"""Insights endpoints: period reports and the topbar notification feed (read-only aggregations)."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import current_user
from ..config import CO2_PER_T_FUEL
from ..db import get_db
from ..models import EquipmentMove, LedgerTx, Shipment, User
from ..services import fleet, ledger
from ..services.ledger import iso
from . import api

router = APIRouter(prefix="/api")

_SEV_RANK = {"high": 0, "medium": 1, "low": 2, "info": 3}


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# --------------------------------------------------------------------------- reports
@router.get("/reports/summary", tags=["reports"])
def reports_summary(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db),
                    user: User = Depends(current_user)):
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days)
    in_period = lambda dt: dt is not None and _aware(dt) >= since  # noqa: E731

    states = api._states(db)
    moving = [s for s in states if s["status"] != "at_port"]
    delays = [s["predicted_delay_h"] for s in moving] or [0]

    ships = db.scalars(select(Shipment)).all()
    by_status = Counter(s.status for s in ships)

    fuel_per_day = sum(fleet.daily_fuel_t(s) for s in moving)
    fuel_t = fuel_per_day * days

    alerts = api._alerts(db, states)

    moves = [m for m in db.scalars(select(EquipmentMove).where(EquipmentMove.status == "executed")).all()
             if in_period(m.created_at)]

    L = ledger.get_ledger()
    txs = db.scalars(select(LedgerTx).where(LedgerTx.contract == L.contract_key)).all()
    txs_period = [t for t in txs if in_period(t.timestamp)]

    top = sorted(moving, key=lambda s: -s["predicted_delay_h"])[:5]
    return {
        "period_days": days,
        "from": since.isoformat(),
        "to": now.isoformat(),
        "shipments": {
            "total": len(ships),
            "created_in_period": sum(1 for s in ships if in_period(s.created_at)),
            "by_status": dict(sorted(by_status.items())),
        },
        "fleet": {
            "total_vessels": len(states), "active_vessels": len(moving),
            "avg_predicted_delay_h": round(sum(delays) / len(delays), 1),
            "on_time_pct": round(sum(1 for d in delays if d < 24) / len(delays) * 100, 1),
            "fuel_t": round(fuel_t, 1),
            "co2_t": round(fuel_t * CO2_PER_T_FUEL, 1),
            "fuel_t_per_day": round(fuel_per_day, 1),
            "note": "Fuel/CO2 = current fleet daily burn (cubic speed law) x days in period.",
        },
        "alerts": {
            "total": len(alerts),
            "by_type": dict(Counter(a["type"] for a in alerts)),
            "by_severity": dict(Counter(a["severity"] for a in alerts)),
        },
        "inventory": {
            "moves_executed": len(moves),
            "teu_moved": int(sum(m.qty for m in moves)),
            "cost_usd": round(sum(m.cost_usd for m in moves), 2),
            "co2_t": round(sum(m.co2_t or 0 for m in moves), 2),
        },
        "blockchain": {
            "mode": L.mode,
            "tx_total": len(txs),
            "tx_in_period": len(txs_period),
            "by_action": dict(Counter(t.action for t in txs_period)),
        },
        "top_delayed_vessels": [
            {"id": s["id"], "name": s["name"], "origin": s["origin_name"], "destination": s["destination_name"],
             "predicted_delay_h": s["predicted_delay_h"], "delay_risk": s["delay_risk"],
             "eta_predicted": s["eta_predicted"]} for s in top
        ],
    }


# --------------------------------------------------------------------------- notifications
_LEDGER_KIND = {"MINT": ("ebl_minted", "New eBL minted"), "EVENT": ("custody_event", "Custody event"),
                "TRANSFER": ("title_transfer", "Title transferred")}


@router.get("/notifications", tags=["notifications"])
def notifications(limit: int = Query(30, ge=1, le=200), db: Session = Depends(get_db),
                  user: User = Depends(current_user)):
    items = []
    now_iso = datetime.now(timezone.utc).isoformat()
    for a in api._alerts(db, api._states(db)):
        link = (f"/shipments/{a['shipment_id']}" if a.get("shipment_id")
                else "/fleet")
        items.append({"id": f"alert:{a['id']}", "kind": f"alert_{a['type']}", "severity": a["severity"],
                      "title": a["title"], "body": a["message"], "at": a.get("created_at") or now_iso, "link": link})

    L = ledger.get_ledger()
    rows = db.scalars(select(LedgerTx).where(LedgerTx.contract == L.contract_key)
                      .order_by(LedgerTx.id.desc()).limit(limit)).all()
    ebl_to_id = dict(db.execute(select(Shipment.ebl_number, Shipment.id)).all())
    for r in rows:
        kind, label = _LEDGER_KIND.get(r.action, ("ledger_tx", r.action.title()))
        sid = ebl_to_id.get(r.ebl_number)
        items.append({"id": f"tx:{r.tx_hash}", "kind": kind, "severity": "info",
                      "title": f"{label}: {r.ebl_number}", "body": f"{r.summary} — by {r.actor}",
                      "at": iso(r.timestamp), "link": f"/shipments/{sid}" if sid else "/ledger",
                      "ebl_number": r.ebl_number, "tx_hash": r.tx_hash})

    def key(it):
        at = it["at"]
        ts = datetime.fromisoformat(at.replace("Z", "+00:00")).timestamp() if at else 0.0
        return (-ts, _SEV_RANK.get(it["severity"], 9))

    items.sort(key=key)
    return items[:limit]

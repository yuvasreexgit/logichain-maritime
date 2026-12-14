"""Container (equipment) inventory & empty-container repositioning endpoints (see docs/API.md)."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..auth import current_user, require_roles
from ..db import get_db
from ..models import User
from ..services import inventory as inv

router = APIRouter(prefix="/api")

EquipmentType = Literal["20DC", "40HC", "40RF"]


class RepositionIn(BaseModel):
    equipment_type: EquipmentType = "40HC"
    horizon_weeks: int = Field(4, ge=1, le=12)
    allow_leasing: bool = True


@router.get("/inventory", tags=["inventory"])
def inventory_summary(equipment_type: EquipmentType | None = Query(None), db: Session = Depends(get_db),
                      user: User = Depends(current_user)):
    try:
        return inv.summary(db, equipment_type)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/inventory/moves", tags=["inventory"])
def inventory_moves(limit: int = Query(50, ge=1, le=500), db: Session = Depends(get_db),
                    user: User = Depends(current_user)):
    return inv.recent_moves(db, limit)


@router.post("/inventory/reposition", tags=["inventory"])
def reposition_plan(body: RepositionIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    try:
        return inv.optimize(db, body.equipment_type, body.horizon_weeks, body.allow_leasing)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.post("/inventory/reposition/execute", tags=["inventory"])
def reposition_execute(body: RepositionIn, db: Session = Depends(get_db),
                       user: User = Depends(require_roles("admin", "carrier"))):
    try:
        return inv.execute(db, user.username, body.equipment_type, body.horizon_weeks, body.allow_leasing)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/inventory/real-empties", tags=["inventory"])
def real_empties(months: int = Query(36, ge=12, le=120)):
    """REAL monthly empty-container flows at Los Angeles and Long Beach (public port statistics)."""
    return inv.real_empty_flows(months)


@router.get("/inventory/{port_code}", tags=["inventory"])
def inventory_port(port_code: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    try:
        return inv.detail(db, port_code)
    except KeyError:
        raise HTTPException(404, f"Unknown port '{port_code}'")

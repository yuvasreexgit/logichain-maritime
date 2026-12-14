"""Real-data ETA model: replay held-out real AIS arrivals (see app/services/real_eta.py)."""
from fastapi import APIRouter, HTTPException, Query

from ..services import real_eta

router = APIRouter(prefix="/api/predict", tags=["ai"])


@router.get("/real-arrivals")
def real_arrivals(limit: int = Query(200, ge=1, le=1000)):
    """Real test-day arrivals (Danish AIS, never used in training), most-observed first."""
    return real_eta.list_arrivals(limit)


@router.get("/real-arrivals/{aid}")
def real_arrival(aid: str):
    """Snapshot-by-snapshot replay: model vs actual vs distance÷speed vs the crew's reported ETA."""
    try:
        return real_eta.arrival_detail(aid)
    except KeyError:
        raise HTTPException(404, "Unknown arrival id")

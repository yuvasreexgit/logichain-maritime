"""Live data endpoints: real ship positions (AIS) and live sea conditions. Public, read-only (see docs/API.md)."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from ..services import live_data, routing

router = APIRouter(prefix="/api/live", tags=["live data"])


def _unavailable(e: Exception):
    raise HTTPException(503, str(e))


@router.get("/ships")
def ships(moving_only: bool = Query(True, description="Only ships making at least 0.5 kn"),
          limit: int = Query(600, ge=1, le=2000),
          ship_type: str | None = Query(None, description="Cargo, Tanker, Passenger, …")):
    """Real ships right now, from the open Digitraffic AIS feed (Baltic Sea)."""
    try:
        return live_data.live_ships(moving_only, limit, ship_type)
    except live_data.LiveDataUnavailable as e:
        _unavailable(e)


@router.get("/sea-state")
def sea_state(lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180)):
    """Live waves, swell, surface current and wind at one point (Open-Meteo)."""
    try:
        return live_data.sea_state(lat, lon)
    except live_data.LiveDataUnavailable as e:
        _unavailable(e)


class RouteWeatherIn(BaseModel):
    path: list[list[float]] | None = Field(None, description="[[lat, lon], …] — e.g. a route from /routes/optimize")
    origin: str | None = Field(None, description="Port code; used with destination when no path is given")
    destination: str | None = None
    speed_kn: float = Field(16.0, ge=5, le=30)
    samples: int = Field(16, ge=4, le=40)


@router.post("/route-weather")
def route_weather(body: RouteWeatherIn):
    """Live sea conditions sampled along a route, and the estimated weather delay at the given speed."""
    path = body.path
    if not path:
        if not (body.origin and body.destination):
            raise HTTPException(400, "Give a path, or an origin and destination port")
        r = routing.sea_route(body.origin.upper(), body.destination.upper())
        if not r:
            raise HTTPException(400, "No sea route between those ports")
        path = [list(p) for p in r["path"]]
    try:
        return live_data.route_weather(path, body.speed_kn, body.samples)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except live_data.LiveDataUnavailable as e:
        _unavailable(e)

from typing import Literal

from pydantic import BaseModel, Field


class LoginIn(BaseModel):
    username: str
    password: str


class ShipmentIn(BaseModel):
    container_no: str = Field(min_length=4, max_length=15)
    cargo: str = Field(min_length=2, max_length=120)
    cargo_type: Literal["dry", "reefer", "hazardous"] = "dry"
    weight_t: float = Field(gt=0, le=40 * 10)
    teu: int = Field(ge=1, le=10)
    consignee: str = Field(min_length=2, max_length=100)
    vessel_id: int
    origin: str
    destination: str
    temp_setpoint_c: float | None = Field(default=None, ge=-30, le=25)


class EventIn(BaseModel):
    event_type: str
    location: str = Field(min_length=2, max_length=120)
    notes: str | None = ""


class TransferIn(BaseModel):
    to_holder: str = Field(min_length=2, max_length=100)


class PredictIn(BaseModel):
    origin: str
    destination: str
    vessel_type: Literal["container", "tanker", "bulker", "reefer", "roro"] = "container"
    teu_capacity: int = Field(default=8000, ge=0, le=25000)
    vessel_age_years: int = Field(default=8, ge=0, le=40)
    departure_date: str | None = None
    speed_kn: float = Field(default=17, ge=8, le=26)
    weather_severity: float | None = Field(default=None, ge=0, le=1)
    origin_congestion: float | None = Field(default=None, ge=0, le=1)
    dest_congestion: float | None = Field(default=None, ge=0, le=1)
    route_via: Literal["auto", "suez", "cape", "panama"] = "auto"


class OptimizeIn(BaseModel):
    origin: str
    destination: str
    vessel_type: Literal["container", "tanker", "bulker", "reefer", "roro"] = "container"
    teu_capacity: int = Field(default=8000, ge=0, le=25000)
    speed_kn: float = Field(default=16, ge=8, le=26)
    objective: Literal["balanced", "time", "cost", "co2"] = "balanced"
    avoid: list[Literal["suez", "panama", "red_sea", "malacca"]] = []


class MultiStopIn(BaseModel):
    ports: list[str] = Field(min_length=2, max_length=12)
    start: str
    return_to_start: bool = False

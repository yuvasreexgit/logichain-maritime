"""SQLAlchemy ORM models (works with SQLite and PostgreSQL)."""
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(20))
    organisation: Mapped[str] = mapped_column(String(100))
    wallet: Mapped[str] = mapped_column(String(42))
    wallet_index: Mapped[int] = mapped_column(Integer)  # Hardhat dev account index


class Port(Base):
    __tablename__ = "ports"
    code: Mapped[str] = mapped_column(String(5), primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    country: Mapped[str] = mapped_column(String(60))
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    congestion_index: Mapped[float] = mapped_column(Float)
    avg_wait_h: Mapped[float] = mapped_column(Float)


class Vessel(Base):
    __tablename__ = "vessels"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    imo: Mapped[str] = mapped_column(String(10), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    type: Mapped[str] = mapped_column(String(20))
    teu_capacity: Mapped[int] = mapped_column(Integer)
    age_years: Mapped[int] = mapped_column(Integer)
    service_speed_kn: Mapped[float] = mapped_column(Float)
    origin: Mapped[str] = mapped_column(String(5))
    destination: Mapped[str] = mapped_column(String(5))
    progress0: Mapped[float] = mapped_column(Float)  # voyage-cycle phase at server start (0..1)


class Shipment(Base):
    __tablename__ = "shipments"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    ebl_number: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    token_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    container_no: Mapped[str] = mapped_column(String(15))
    cargo: Mapped[str] = mapped_column(String(120))
    cargo_type: Mapped[str] = mapped_column(String(20))
    weight_t: Mapped[float] = mapped_column(Float)
    teu: Mapped[int] = mapped_column(Integer)
    shipper: Mapped[str] = mapped_column(String(100))
    consignee: Mapped[str] = mapped_column(String(100))
    current_holder: Mapped[str] = mapped_column(String(100))
    vessel_id: Mapped[int] = mapped_column(ForeignKey("vessels.id"))
    origin: Mapped[str] = mapped_column(String(5))
    destination: Mapped[str] = mapped_column(String(5))
    status: Mapped[str] = mapped_column(String(30), default="booked")
    temp_setpoint_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    doc_hash: Mapped[str | None] = mapped_column(String(66), nullable=True)
    chain_tx: Mapped[str | None] = mapped_column(String(66), nullable=True)
    chain_contract: Mapped[str | None] = mapped_column(String(66), nullable=True)

    vessel = relationship("Vessel")
    events = relationship("CustodyEvent", order_by="CustodyEvent.id", cascade="all, delete-orphan")
    transfers = relationship("TitleTransfer", order_by="TitleTransfer.id", cascade="all, delete-orphan")
    temperatures = relationship("TemperatureReading", order_by="TemperatureReading.ts", cascade="all, delete-orphan")


class CustodyEvent(Base):
    __tablename__ = "custody_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id"), index=True)
    event_type: Mapped[str] = mapped_column(String(30))
    location: Mapped[str] = mapped_column(String(120))
    actor: Mapped[str] = mapped_column(String(100))
    notes: Mapped[str] = mapped_column(Text, default="")
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    data_hash: Mapped[str | None] = mapped_column(String(66), nullable=True)
    tx_hash: Mapped[str | None] = mapped_column(String(66), nullable=True)
    block_number: Mapped[int | None] = mapped_column(Integer, nullable=True)


class TitleTransfer(Base):
    __tablename__ = "title_transfers"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id"), index=True)
    from_holder: Mapped[str] = mapped_column(String(100))
    to_holder: Mapped[str] = mapped_column(String(100))
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    tx_hash: Mapped[str | None] = mapped_column(String(66), nullable=True)
    block_number: Mapped[int | None] = mapped_column(Integer, nullable=True)


class TemperatureReading(Base):
    __tablename__ = "temperature_readings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    temp_c: Mapped[float] = mapped_column(Float)


class LedgerTx(Base):
    """Mirror of every on-chain write (real Ethereum tx or simulated block) for the ledger UI."""
    __tablename__ = "ledger_txs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tx_hash: Mapped[str] = mapped_column(String(66), index=True)
    block_number: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(10))
    ebl_number: Mapped[str] = mapped_column(String(40))
    actor: Mapped[str] = mapped_column(String(100))
    summary: Mapped[str] = mapped_column(Text)
    payload_hash: Mapped[str] = mapped_column(String(66))
    prev_hash: Mapped[str] = mapped_column(String(66))
    mode: Mapped[str] = mapped_column(String(10))
    contract: Mapped[str | None] = mapped_column(String(66), nullable=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    is_seed: Mapped[bool] = mapped_column(Boolean, default=False)


# --------------------------------------------------------------------------- equipment inventory
class ContainerStock(Base):
    """Empty containers on hand per port and equipment type (TEU)."""
    __tablename__ = "container_stock"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    port_code: Mapped[str] = mapped_column(String(5), index=True)
    equipment_type: Mapped[str] = mapped_column(String(5))  # 20DC | 40HC | 40RF
    on_hand: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class EquipmentMove(Base):
    """An empty-container repositioning move (or a short-term lease when from_port == 'LEASE')."""
    __tablename__ = "equipment_moves"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    plan_id: Mapped[str] = mapped_column(String(20), index=True)
    from_port: Mapped[str] = mapped_column(String(10))
    to_port: Mapped[str] = mapped_column(String(5))
    equipment_type: Mapped[str] = mapped_column(String(5))
    qty: Mapped[int] = mapped_column(Integer)  # TEU
    distance_nm: Mapped[float] = mapped_column(Float, default=0.0)
    cost_usd: Mapped[float] = mapped_column(Float)
    co2_t: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(10), default="planned")  # planned | executed
    created_by: Mapped[str] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# --------------------------------------------------------------------------- eBL documents
class ShipmentDocument(Base):
    """An uploaded Bill of Lading PDF version; its Keccak-256 hash is anchored as a custody event."""
    __tablename__ = "shipment_documents"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id"), index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    filename: Mapped[str] = mapped_column(String(120))
    size: Mapped[int] = mapped_column(Integer)
    file_hash: Mapped[str] = mapped_column(String(66), index=True)
    uploaded_by: Mapped[str] = mapped_column(String(100))
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    event_id: Mapped[int | None] = mapped_column(ForeignKey("custody_events.id"), nullable=True)
    tx_hash: Mapped[str | None] = mapped_column(String(66), nullable=True)
    block_number: Mapped[int | None] = mapped_column(Integer, nullable=True)

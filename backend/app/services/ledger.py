"""Blockchain bridge.

Two interchangeable back-ends behind one interface:

* **EthereumLedger** — talks to a Hardhat node over JSON-RPC (web3.py). If the node is
  running but the contract is not deployed yet (e.g. fresh `npx hardhat node`), the backend
  deploys `EBLRegistry` itself from the compiled artifact and registers all organisations.
  Every write is a real transaction signed by the acting organisation's wallet.
* **SimulatedLedger** — a hash-chained append-only ledger stored in the database
  (block_n.hash = keccak(prev_hash ‖ payload_hash ‖ action ‖ timestamp)). Used automatically
  when no node is available so the platform always works.

Both mirror every write into the `ledger_txs` table for the ledger explorer UI.
"""
from __future__ import annotations

import json
import logging
import threading
import time
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session
from web3 import Web3

from .. import config
from ..models import CustodyEvent, LedgerTx, Shipment, TitleTransfer
from ..reference_data import EXTRA_ORGS, HARDHAT_ACCOUNTS, SHIPMENT_STATUSES, USERS

log = logging.getLogger("logichain.ledger")
_lock = threading.RLock()

ARTIFACT = config.PROJECT_DIR / "blockchain" / "artifacts" / "contracts" / "EBLRegistry.sol" / "EBLRegistry.json"
ORG_WALLET_INDEX = {org: idx for _, _, org, idx in USERS} | {org: idx for org, idx in EXTRA_ORGS}


# ------------------------------------------------------------------ hashing helpers
def keccak_hex(text: str) -> str:
    return "0x" + Web3.keccak(text=text).hex().removeprefix("0x")


def as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def iso(dt: datetime | None) -> str | None:
    return as_utc(dt).isoformat().replace("+00:00", "Z") if dt else None


def canonical(obj: dict) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def document_payload(s: Shipment) -> dict:
    return {
        "ebl_number": s.ebl_number, "container_no": s.container_no, "cargo": s.cargo, "cargo_type": s.cargo_type,
        "weight_t": round(float(s.weight_t), 3), "teu": int(s.teu), "shipper": s.shipper, "consignee": s.consignee,
        "origin": s.origin, "destination": s.destination, "vessel_id": int(s.vessel_id),
        "temp_setpoint_c": None if s.temp_setpoint_c is None else round(float(s.temp_setpoint_c), 2),
    }


def document_hash(s: Shipment) -> str:
    return keccak_hex(canonical(document_payload(s)))


def event_hash(s: Shipment, e: CustodyEvent) -> str:
    return keccak_hex(canonical({
        "ebl_number": s.ebl_number, "event_type": e.event_type, "location": e.location, "actor": e.actor,
        "notes": e.notes or "", "timestamp": int(as_utc(e.timestamp).timestamp()),
    }))


def wallet_for_org(name: str) -> str:
    idx = ORG_WALLET_INDEX.get(name)
    if idx is not None:
        return HARDHAT_ACCOUNTS[idx][0]
    # Unregistered party: deterministic address derived from its name
    return Web3.to_checksum_address("0x" + Web3.keccak(text=name).hex().removeprefix("0x")[-40:])


def index_for_org(name: str) -> int:
    return ORG_WALLET_INDEX.get(name, 0)  # unknown orgs act through the operator account


# ------------------------------------------------------------------ base
class _Base:
    mode = "base"
    network = ""
    contract_key = ""
    contract_address: str | None = None

    def _mirror(self, db: Session, tx_hash, block, action, ebl, actor, summary, payload_hash, is_seed=False):
        prev = db.scalars(select(LedgerTx).where(LedgerTx.contract == self.contract_key)
                          .order_by(LedgerTx.id.desc()).limit(1)).first()
        row = LedgerTx(tx_hash=tx_hash, block_number=block, action=action, ebl_number=ebl, actor=actor,
                       summary=summary, payload_hash=payload_hash, prev_hash=prev.tx_hash if prev else "0x" + "0" * 64,
                       mode=self.mode, contract=self.contract_key, is_seed=is_seed)
        db.add(row)
        db.flush()
        return row


class SimulatedLedger(_Base):
    mode = "simulated"
    network = "LogiChain Simulated Ledger (hash-chained)"
    contract_key = "simulated"

    def connected(self):
        return True

    def _append(self, db, action, ebl, actor, summary, payload_hash, is_seed=False):
        prev = db.scalars(select(LedgerTx).where(LedgerTx.contract == self.contract_key)
                          .order_by(LedgerTx.id.desc()).limit(1)).first()
        prev_hash = prev.tx_hash if prev else "0x" + "0" * 64
        block = (prev.block_number + 1) if prev else 1
        ts = time.time_ns()
        tx_hash = keccak_hex(f"{prev_hash}|{payload_hash}|{action}|{ebl}|{ts}")
        self._mirror(db, tx_hash, block, action, ebl, actor, summary, payload_hash, is_seed)
        return tx_hash, block

    def issue(self, db, s: Shipment, actor_org: str, is_seed=False):
        token_id = db.query(LedgerTx).filter(LedgerTx.contract == self.contract_key, LedgerTx.action == "MINT").count() + 1
        tx, block = self._append(db, "MINT", s.ebl_number, actor_org,
                                 f"eBL #{token_id} issued to {s.shipper}", s.doc_hash, is_seed)
        return tx, block, token_id

    def record_event(self, db, s, e: CustodyEvent, is_seed=False):
        return self._append(db, "EVENT", s.ebl_number, e.actor, f"{e.event_type} @ {e.location}", e.data_hash, is_seed)

    def transfer(self, db, s, from_holder, to_holder, actor_org, is_seed=False):
        return self._append(db, "TRANSFER", s.ebl_number, actor_org, f"Title {from_holder} → {to_holder}",
                            keccak_hex(f"{s.ebl_number}|{from_holder}|{to_holder}"), is_seed)

    def onchain_record(self, db, s: Shipment):
        mint = db.scalars(select(LedgerTx).where(LedgerTx.contract == self.contract_key, LedgerTx.action == "MINT",
                                                 LedgerTx.ebl_number == s.ebl_number).order_by(LedgerTx.id.desc())).first()
        if not mint:
            return None
        evs = db.scalars(select(LedgerTx).where(LedgerTx.contract == self.contract_key, LedgerTx.action == "EVENT",
                                                LedgerTx.ebl_number == s.ebl_number, LedgerTx.id > mint.id)
                         .order_by(LedgerTx.id)).all()
        return {"doc_hash": mint.payload_hash, "event_hashes": [e.payload_hash for e in evs], "holder": None}

    def chain_integrity(self, db) -> bool:
        rows = db.scalars(select(LedgerTx).where(LedgerTx.contract == self.contract_key).order_by(LedgerTx.id)).all()
        return all(b.prev_hash == a.tx_hash for a, b in zip(rows, rows[1:]))

    def block_number(self, db):
        last = db.scalars(select(LedgerTx).where(LedgerTx.contract == self.contract_key)
                          .order_by(LedgerTx.id.desc()).limit(1)).first()
        return last.block_number if last else 0


class EthereumLedger(_Base):
    mode = "ethereum"

    def __init__(self, w3: Web3, address: str, abi: list):
        self.w3 = w3
        self.contract_address = address
        self.contract = w3.eth.contract(address=address, abi=abi)
        genesis = w3.eth.get_block(0)["hash"].hex().removeprefix("0x")[:12]
        self.contract_key = f"{address}:{genesis}"
        self.network = f"Hardhat Local (chainId {w3.eth.chain_id})"

    def connected(self):
        try:
            return self.w3.is_connected()
        except Exception:
            return False

    def _send(self, fn, actor_org):
        sender = HARDHAT_ACCOUNTS[index_for_org(actor_org)][0]
        tx_hash = fn.transact({"from": sender})
        receipt = self.w3.eth.wait_for_transaction_receipt(tx_hash, timeout=30)
        if receipt.status != 1:
            raise RuntimeError("Transaction reverted")
        return receipt

    @staticmethod
    def _h(receipt):
        return "0x" + receipt.transactionHash.hex().removeprefix("0x")

    def issue(self, db, s, actor_org, is_seed=False):
        rc = self._send(self.contract.functions.issue(s.ebl_number, bytes.fromhex(s.doc_hash[2:]),
                                                      wallet_for_org(s.current_holder)), actor_org)
        token_id = self.contract.events.EblIssued().process_receipt(rc)[0]["args"]["tokenId"]
        tx = self._h(rc)
        self._mirror(db, tx, rc.blockNumber, "MINT", s.ebl_number, actor_org,
                     f"eBL #{token_id} issued to {s.current_holder}", s.doc_hash, is_seed)
        return tx, rc.blockNumber, int(token_id)

    def record_event(self, db, s, e, is_seed=False):
        status = SHIPMENT_STATUSES.index(e.event_type) if e.event_type in SHIPMENT_STATUSES else 3
        rc = self._send(self.contract.functions.recordEvent(s.token_id, status, bytes.fromhex(e.data_hash[2:]),
                                                            e.location[:64]), e.actor)
        tx = self._h(rc)
        self._mirror(db, tx, rc.blockNumber, "EVENT", s.ebl_number, e.actor, f"{e.event_type} @ {e.location}",
                     e.data_hash, is_seed)
        return tx, rc.blockNumber

    def transfer(self, db, s, from_holder, to_holder, actor_org, is_seed=False):
        rc = self._send(self.contract.functions.transferTitle(s.token_id, wallet_for_org(to_holder)), actor_org)
        tx = self._h(rc)
        self._mirror(db, tx, rc.blockNumber, "TRANSFER", s.ebl_number, actor_org,
                     f"Title {from_holder} → {to_holder}", keccak_hex(f"{s.ebl_number}|{from_holder}|{to_holder}"), is_seed)
        return tx, rc.blockNumber

    def onchain_record(self, db, s: Shipment):
        try:
            num, doc, _issuer, holder, _st, _at, _sur, count = self.contract.functions.getEbl(s.token_id).call()
        except Exception:
            return None
        if num != s.ebl_number:
            return None
        hashes = []
        for i in range(count):
            ev = self.contract.functions.custodyEventAt(s.token_id, i).call()
            hashes.append("0x" + ev[1].hex().removeprefix("0x"))
        return {"doc_hash": "0x" + doc.hex().removeprefix("0x"), "event_hashes": hashes, "holder": holder}

    def chain_integrity(self, db) -> bool:
        return True  # guaranteed by Ethereum consensus

    def block_number(self, db):
        try:
            return self.w3.eth.block_number
        except Exception:
            return 0


# ------------------------------------------------------------------ factory / lifecycle
_ledger: _Base | None = None
_needs_resync = False


def _deploy(w3: Web3) -> tuple[str, list]:
    art = json.loads(ARTIFACT.read_text())
    admin = HARDHAT_ACCOUNTS[0][0]
    factory = w3.eth.contract(abi=art["abi"], bytecode=art["bytecode"])
    rc = w3.eth.wait_for_transaction_receipt(factory.constructor().transact({"from": admin}))
    address = rc.contractAddress
    c = w3.eth.contract(address=address, abi=art["abi"])
    for org, idx in ORG_WALLET_INDEX.items():
        if idx == 0:
            continue
        w3.eth.wait_for_transaction_receipt(
            c.functions.registerParticipant(HARDHAT_ACCOUNTS[idx][0], org, True).transact({"from": admin}))
    config.DEPLOYMENT_FILE.parent.mkdir(parents=True, exist_ok=True)
    config.DEPLOYMENT_FILE.write_text(json.dumps({"address": address, "chainId": w3.eth.chain_id, "abi": art["abi"],
                                                  "deployedAt": datetime.now(timezone.utc).isoformat(),
                                                  "deployedBy": "backend-auto"}, indent=2))
    log.info("Auto-deployed EBLRegistry at %s", address)
    return address, art["abi"]


def _contract_changed(onchain_code: bytes) -> bool:
    """True when the compiled contract differs from the deployed one (e.g. after a fix to EBLRegistry.sol):
    then a fresh contract is deployed and shipments are re-anchored to it by resync()."""
    try:
        art = json.loads(ARTIFACT.read_text())
        compiled = bytes.fromhex(art["deployedBytecode"].removeprefix("0x"))
        return bool(compiled) and compiled != bytes(onchain_code)
    except Exception:
        return False


def _try_ethereum() -> EthereumLedger | None:
    try:
        w3 = Web3(Web3.HTTPProvider(config.ETH_RPC_URL, request_kwargs={"timeout": 4}))
        if not w3.is_connected():
            return None
        address, abi = None, None
        if config.DEPLOYMENT_FILE.exists():
            dep = json.loads(config.DEPLOYMENT_FILE.read_text())
            code = w3.eth.get_code(dep["address"])
            if code not in (b"", b"\x00") and not _contract_changed(code):
                address, abi = Web3.to_checksum_address(dep["address"]), dep["abi"]
        if address is None:
            if not ARTIFACT.exists():
                log.warning("Hardhat node found but contract not compiled (run `npx hardhat compile`).")
                return None
            address, abi = _deploy(w3)
        return EthereumLedger(w3, address, abi)
    except Exception as exc:  # pragma: no cover
        log.warning("Ethereum ledger unavailable: %s", exc)
        return None


def init_ledger() -> _Base:
    global _ledger
    with _lock:
        eth = None if config.CHAIN_MODE == "simulated" else _try_ethereum()
        if eth is None and config.CHAIN_MODE == "ethereum":
            raise RuntimeError(f"CHAIN_MODE=ethereum but no node/contract at {config.ETH_RPC_URL}")
        _ledger = eth or SimulatedLedger()
        log.info("Ledger mode: %s (%s)", _ledger.mode, _ledger.network)
        return _ledger


def get_ledger() -> _Base:
    global _ledger
    if _ledger is None:
        init_ledger()
    elif _ledger.mode == "ethereum" and not _ledger.connected():
        log.warning("Ethereum node lost — switching to simulated ledger")
        global _needs_resync
        _ledger = SimulatedLedger()
        _needs_resync = True
    return _ledger


def ready(db: Session) -> _Base:
    """Ledger to use for a write; re-anchors history first if the mode changed at runtime."""
    global _needs_resync
    L = get_ledger()
    if _needs_resync:
        _needs_resync = False
        resync(db)
    return L


def lock():
    return _lock


def anchor_shipment(db: Session, s: Shipment, is_seed=False):
    """(Re-)write a shipment's full history to the current ledger: mint, events, transfers in time order."""
    L = get_ledger()
    original_holder_chain = [s.shipper] + [t.to_holder for t in s.transfers]
    final_holder = s.current_holder
    s.current_holder = s.shipper
    s.doc_hash = document_hash(s)
    tx, _block, token = L.issue(db, s, s.shipper, is_seed)
    s.token_id, s.chain_tx, s.chain_contract = token, tx, L.contract_key
    timeline = [(e.timestamp, 0, e) for e in s.events] + [(t.timestamp, 1, t) for t in s.transfers]
    timeline.sort(key=lambda x: (as_utc(x[0]), x[1]))
    holder = s.shipper
    for _, kind, item in timeline:
        if kind == 0:
            item.data_hash = event_hash(s, item)
            item.tx_hash, item.block_number = L.record_event(db, s, item, is_seed)
        else:
            item.tx_hash, item.block_number = L.transfer(db, s, holder, item.to_holder, holder, is_seed)
            holder = item.to_holder
    s.current_holder = final_holder
    _ = original_holder_chain


def resync(db: Session):
    """Re-anchor shipments that are not on the current ledger (new node, mode switch, ...)."""
    L = get_ledger()
    with _lock:
        stale = [s for s in db.scalars(select(Shipment).order_by(Shipment.id)).all()
                 if s.chain_contract != L.contract_key or (L.mode == "ethereum" and not L.onchain_record(db, s))]
        for s in stale:
            anchor_shipment(db, s, is_seed=True)
        db.commit()
        if stale:
            log.info("Anchored %d shipment(s) on %s ledger", len(stale), L.mode)
        return len(stale)

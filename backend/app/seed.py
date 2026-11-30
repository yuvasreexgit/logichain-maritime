"""Seeds the database with demo organisations, ports, fleet and a realistic shipment book."""
from __future__ import annotations

import math
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from .auth import hash_password
from .models import Port, Shipment, TemperatureReading, User, Vessel
from .reference_data import DEMO_PASSWORD, FLEET, HARDHAT_ACCOUNTS, PORT_INDEX, PORTS, USERS
from .services import shipments as svc
from .services.fleet import vessel_state

# cargo, type, weight per TEU (t), temp setpoint
CARGO = [
    ("Basmati Rice", "dry", 21.0, None), ("Cotton Yarn", "dry", 16.5, None), ("Auto Components", "dry", 12.0, None),
    ("Pharmaceuticals (API)", "reefer", 9.5, 4.0), ("Frozen Shrimp", "reefer", 20.0, -18.0),
    ("Fresh Grapes", "reefer", 19.0, 0.5), ("Frozen Beef", "reefer", 22.0, -20.0),
    ("Consumer Electronics", "dry", 8.0, None), ("Solar Panels", "dry", 11.0, None),
    ("Specialty Chemicals (IMO 3)", "hazardous", 18.0, None), ("Coffee Beans", "dry", 19.5, None),
    ("Steel Coils", "dry", 24.0, None), ("Textiles & Garments", "dry", 7.5, None), ("Bananas", "reefer", 20.5, 13.5),
]
CONSIGNEES = ["Maasvlakte Imports BV", "Hamburg Food Distributors GmbH", "Pacific Retail Group Inc",
              "Global Commodities Trading SA", "Shenzhen Electronics Co"]
SHIPPERS = ["Konkan Exports Ltd", "Konkan Exports Ltd", "Shenzhen Electronics Co", "Global Commodities Trading SA"]
PREFIX = ["MSCU", "MAEU", "CMAU", "HLXU", "ONEU", "OOLU", "EGLV", "TGHU"]


def seed(db: Session):
    if db.query(User).count():
        return False
    rnd = random.Random(2026)
    for username, role, org, idx in USERS:
        db.add(User(username=username, password_hash=hash_password(DEMO_PASSWORD), role=role, organisation=org,
                    wallet=HARDHAT_ACCOUNTS[idx][0], wallet_index=idx))
    for code, name, country, lat, lon, cong, wait in PORTS:
        db.add(Port(code=code, name=name, country=country, lat=lat, lon=lon, congestion_index=cong, avg_wait_h=wait))
    vessels = []
    for vid, imo, name, vtype, teu, age, speed, o, d, ph in FLEET:
        v = Vessel(id=vid, imo=imo, name=name, type=vtype, teu_capacity=teu, age_years=age, service_speed_kn=speed,
                   origin=o, destination=d, progress0=ph)
        db.add(v)
        vessels.append(v)
    db.flush()

    now = datetime.now(timezone.utc).replace(microsecond=0)
    n = 0
    excursions = 0
    for v in vessels:
        if v.type in ("tanker", "bulker"):
            continue
        st = vessel_state(v)
        o, d, prog = st["origin"], st["destination"], st["progress"]
        departed = datetime.fromisoformat(st["departed_at"].replace("Z", "+00:00"))
        for _ in range(2 if v.type != "reefer" else 2):
            n += 1
            cargo, ctype, wpt, setp = rnd.choice([c for c in CARGO if (c[1] == "reefer") == (v.type == "reefer")]
                                                 if v.type == "reefer" else CARGO)
            teu = rnd.choice([1, 1, 2, 2, 4])
            shipper = rnd.choice(SHIPPERS) if o not in ("INNSA", "INMUN", "INMAA") else "Konkan Exports Ltd"
            consignee = rnd.choice(CONSIGNEES)
            created = departed - timedelta(days=rnd.uniform(4, 9))
            s = svc.create_shipment(
                db, shipper=shipper, container_no=f"{rnd.choice(PREFIX)}{rnd.randint(1000000, 9999999)}", cargo=cargo,
                cargo_type=ctype, weight_t=round(wpt * teu * rnd.uniform(0.85, 1.0), 1), teu=teu, consignee=consignee,
                vessel_id=v.id, origin=o, destination=d, temp_setpoint_c=setp, created_at=created, anchor=False)
            on, dn = PORT_INDEX[o][1], PORT_INDEX[d][1]
            timeline = [("gate_in", on, "Western Gateway Terminals" if o == "INNSA" else "Oceanic Lines",
                         "Container gated in, VGM verified", created + timedelta(days=1.5)),
                        ("loaded", on, "Oceanic Lines", f"Loaded on {v.name}", departed - timedelta(hours=10)),
                        ("in_transit", on, "Oceanic Lines", f"{v.name} departed {on}", departed)]
            if st["status"] == "at_port":
                timeline += [("discharged", dn, "Oceanic Lines", "Discharged at destination terminal",
                              now - timedelta(hours=6))]
            for et, loc, actor, note, ts in timeline:
                if ts < now:
                    svc.add_event(db, s, event_type=et, location=loc, actor=actor, notes=note, timestamp=ts, anchor=False)
            if rnd.random() < 0.45:
                svc.transfer_title(db, s, to_holder="Meridian Trade Bank", actor=shipper,
                                   timestamp=departed + timedelta(hours=8), anchor=False)
            if s.cargo_type == "reefer":
                exc = excursions < 2 and v.type == "reefer" or (excursions == 0 and n > 6)
                excursions += int(exc)
                _temps(db, s, created + timedelta(days=1.5), now, rnd, excursion=exc)
    db.commit()
    return True


def _temps(db, s: Shipment, start, end, rnd, excursion=False):
    t, i = start, 0
    exc_at = start + (end - start) * 0.6
    while t < end:
        val = s.temp_setpoint_c + 0.35 * math.sin(i / 5) + rnd.gauss(0, 0.25)
        if excursion and exc_at <= t < exc_at + timedelta(hours=9):
            val += 4.5 * math.sin(math.pi * (t - exc_at) / timedelta(hours=9))  # reefer power failure
        db.add(TemperatureReading(shipment_id=s.id, ts=t, temp_c=round(val, 2)))
        t += timedelta(hours=3)
        i += 1

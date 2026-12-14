"""Shipments and blockchain-anchored electronic Bills of Lading (simulated ledger)."""
import re
from datetime import datetime, timezone

import pytest

from tests.conftest import shipment_payload
from tests.conftest import admin_auth

EBL_RE = re.compile(r"^LCAI-EBL-(\d{4})-(\d{4,})$")
HASH_RE = re.compile(r"^0x[0-9a-f]{64}$")


def test_seeded_shipments_present_and_verify(client):
    ships = client.get("/api/shipments", headers=admin_auth(client)).json()
    assert len(ships) >= 5
    for s in ships[-5:]:  # oldest = seeded ones
        assert EBL_RE.match(s["ebl_number"])
        v = client.get(f"/api/shipments/{s['id']}/verify", headers=admin_auth(client)).json()
        assert v["valid"] is True, v["mismatches"]


def test_create_mints_ebl(new_shipment):
    s = new_shipment(container_no="tstu7654321")
    m = EBL_RE.match(s["ebl_number"])
    assert m, s["ebl_number"]
    assert int(m.group(1)) == datetime.now(timezone.utc).year
    assert s["container_no"] == "TSTU7654321"  # normalised to upper case
    assert s["shipper"] == "Konkan Exports Ltd"
    assert s["current_holder"] == "Konkan Exports Ltd"
    assert s["status"] == "booked"
    assert isinstance(s["token_id"], int) and s["token_id"] > 0
    assert HASH_RE.match(s["doc_hash"]) and HASH_RE.match(s["chain_tx"])
    assert s["temp_setpoint_c"] is None
    assert s["origin_name"] and s["destination_name"]


def test_ebl_numbers_are_unique_and_sequential(new_shipment):
    a, b = new_shipment(), new_shipment()
    na, nb = (int(EBL_RE.match(x["ebl_number"]).group(2)) for x in (a, b))
    assert nb > na
    assert b["token_id"] > a["token_id"]


def test_carrier_may_create_shipment(client, carrier_headers):
    r = client.post("/api/shipments", json=shipment_payload(), headers=carrier_headers)
    assert r.status_code == 200
    assert r.json()["shipper"] == "Oceanic Lines"


@pytest.mark.parametrize("overrides,status", [
    ({"vessel_id": 9999}, 400),
    ({"origin": "XXXXX"}, 400),
    ({"destination": "INNSA"}, 400),           # origin == destination
    ({"cargo_type": "reefer"}, 400),           # reefer without a set-point
    ({"weight_t": -1}, 422),
    ({"teu": 0}, 422),
    ({"cargo_type": "bulk"}, 422),
])
def test_create_validation(client, shipper_headers, overrides, status):
    r = client.post("/api/shipments", json=shipment_payload(**overrides), headers=shipper_headers)
    assert r.status_code == status, r.text


def test_reefer_keeps_setpoint(new_shipment):
    s = new_shipment(cargo_type="reefer", temp_setpoint_c=-18.0)
    assert s["temp_setpoint_c"] == -18.0


def test_get_shipment_detail_and_404(client, new_shipment):
    s = new_shipment()
    d = client.get(f"/api/shipments/{s['id']}", headers=admin_auth(client)).json()
    assert d["ebl_number"] == s["ebl_number"]
    assert d["events"] == [] and d["transfers"] == [] and d["temperature"] == []
    assert client.get("/api/shipments/999999", headers=admin_auth(client)).status_code == 404
    assert client.get("/api/shipments/999999/verify", headers=admin_auth(client)).status_code == 404


def test_add_events_updates_status_and_stays_valid(client, new_shipment, carrier_headers, port_headers):
    s = new_shipment()
    sid = s["id"]
    r1 = client.post(f"/api/shipments/{sid}/events", headers=port_headers,
                     json={"event_type": "gate_in", "location": "Nhava Sheva (JNPT)", "notes": "VGM ok"})
    assert r1.status_code == 200, r1.text
    e = r1.json()
    assert e["actor"] == "Western Gateway Terminals"
    assert HASH_RE.match(e["data_hash"]) and HASH_RE.match(e["tx_hash"])
    assert e["timestamp"].endswith("Z")
    r2 = client.post(f"/api/shipments/{sid}/events", headers=carrier_headers,
                     json={"event_type": "loaded", "location": "Nhava Sheva (JNPT)"})
    assert r2.status_code == 200
    assert r2.json()["block_number"] > e["block_number"]

    d = client.get(f"/api/shipments/{sid}", headers=admin_auth(client)).json()
    assert d["status"] == "loaded"
    assert [x["event_type"] for x in d["events"]] == ["gate_in", "loaded"]

    v = client.get(f"/api/shipments/{sid}/verify", headers=admin_auth(client)).json()
    assert v["valid"] is True, v["mismatches"]
    assert v["events_checked"] == 2 and v["events_valid"] == 2


def test_invalid_event_type_400(client, new_shipment, carrier_headers):
    s = new_shipment()
    r = client.post(f"/api/shipments/{s['id']}/events", headers=carrier_headers,
                    json={"event_type": "teleported", "location": "Nowhere"})
    assert r.status_code == 400


def test_event_on_unknown_shipment_404(client, carrier_headers):
    r = client.post("/api/shipments/999999/events", headers=carrier_headers,
                    json={"event_type": "loaded", "location": "Nowhere"})
    assert r.status_code == 404


def test_delivered_shipment_is_closed(client, new_shipment, carrier_headers, shipper_headers):
    s = new_shipment()
    url = f"/api/shipments/{s['id']}"
    assert client.post(f"{url}/events", headers=carrier_headers,
                       json={"event_type": "delivered", "location": "Rotterdam"}).status_code == 200
    assert client.post(f"{url}/events", headers=carrier_headers,
                       json={"event_type": "discharged", "location": "Rotterdam"}).status_code == 400
    assert client.post(f"{url}/transfer", headers=shipper_headers,
                       json={"to_holder": "Meridian Trade Bank"}).status_code == 400


def test_transfer_title_chain(client, new_shipment, shipper_headers, consignee_headers):
    s = new_shipment()
    url = f"/api/shipments/{s['id']}"
    r = client.post(f"{url}/transfer", headers=shipper_headers, json={"to_holder": "Maasvlakte Imports BV"})
    assert r.status_code == 200, r.text
    t = r.json()
    assert t["from_holder"] == "Konkan Exports Ltd" and t["to_holder"] == "Maasvlakte Imports BV"
    assert HASH_RE.match(t["tx_hash"])

    # The old holder can no longer transfer ...
    r = client.post(f"{url}/transfer", headers=shipper_headers, json={"to_holder": "Meridian Trade Bank"})
    assert r.status_code == 403
    # ... but the new holder can.
    r = client.post(f"{url}/transfer", headers=consignee_headers, json={"to_holder": "Meridian Trade Bank"})
    assert r.status_code == 200

    d = client.get(url, headers=admin_auth(client)).json()
    assert d["current_holder"] == "Meridian Trade Bank"
    assert [(x["from_holder"], x["to_holder"]) for x in d["transfers"]] == [
        ("Konkan Exports Ltd", "Maasvlakte Imports BV"), ("Maasvlakte Imports BV", "Meridian Trade Bank")]
    assert client.get(f"{url}/verify").json()["valid"] is True


@pytest.mark.parametrize("role", ["carrier", "port", "consignee"])
def test_non_holder_transfer_forbidden(client, new_shipment, tokens, role):
    s = new_shipment()
    r = client.post(f"/api/shipments/{s['id']}/transfer", headers=tokens[role],
                    json={"to_holder": "Meridian Trade Bank"})
    assert r.status_code == 403
    assert client.get(f"/api/shipments/{s['id']}", headers=admin_auth(client)).json()["current_holder"] == "Konkan Exports Ltd"


def test_admin_can_transfer_any_title(client, new_shipment, admin_headers):
    s = new_shipment()
    r = client.post(f"/api/shipments/{s['id']}/transfer", headers=admin_headers,
                    json={"to_holder": "Meridian Trade Bank"})
    assert r.status_code == 200


def test_transfer_to_current_holder_400(client, new_shipment, shipper_headers):
    s = new_shipment()
    r = client.post(f"/api/shipments/{s['id']}/transfer", headers=shipper_headers,
                    json={"to_holder": "Konkan Exports Ltd"})
    assert r.status_code == 400


def test_tamper_detected_and_restore(client, new_shipment, admin_headers, carrier_headers):
    s = new_shipment(weight_t=20.0)
    sid = s["id"]
    client.post(f"/api/shipments/{sid}/events", headers=carrier_headers,
                json={"event_type": "loaded", "location": "Nhava Sheva (JNPT)"})
    assert client.get(f"/api/shipments/{sid}/verify", headers=admin_auth(client)).json()["valid"] is True

    t = client.post(f"/api/demo/tamper/{sid}", headers=admin_headers).json()
    assert t["tampered"] is True and t["new_value"] == pytest.approx(16.0)
    v = client.get(f"/api/shipments/{sid}/verify", headers=admin_auth(client)).json()
    assert v["valid"] is False
    assert v["doc_hash_match"] is False
    assert v["computed_doc_hash"] != v["onchain_doc_hash"]
    assert any("tamper" in m.lower() for m in v["mismatches"])
    assert v["events_valid"] == 1  # custody events are still intact

    r = client.post(f"/api/demo/restore/{sid}", headers=admin_headers).json()
    assert r["restored"] is True and r["valid"] is True
    assert client.get(f"/api/shipments/{sid}/verify", headers=admin_auth(client)).json()["valid"] is True


def test_restore_round_trips_arbitrary_weight(client, new_shipment, admin_headers):
    s = new_shipment(weight_t=21.3)
    client.post(f"/api/demo/tamper/{s['id']}", headers=admin_headers)
    r = client.post(f"/api/demo/restore/{s['id']}", headers=admin_headers).json()
    assert r["new_value"] == pytest.approx(21.3)
    assert r["valid"] is True


def test_shipment_list_newest_first(client, new_shipment):
    s = new_shipment()
    ships = client.get("/api/shipments", headers=admin_auth(client)).json()
    assert ships[0]["id"] == s["id"]
    ids = [x["id"] for x in ships]
    assert ids == sorted(ids, reverse=True)

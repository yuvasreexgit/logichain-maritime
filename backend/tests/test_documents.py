"""Public tracking + Bill of Lading PDF documents anchored on the ledger."""
import pytest

from app.routers import documents
from tests.conftest import admin_auth

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


@pytest.fixture(autouse=True)
def _tmp_uploads(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "UPLOAD_DIR", tmp_path / "uploads")


def _up(client, sid, headers, data=PDF, ctype="application/pdf", name="bl.pdf"):
    return client.post(f"/api/shipments/{sid}/document", files={"file": (name, data, ctype)}, headers=headers)


# ---------------------------------------------------------------- public tracking
def test_track_public_no_sensitive_fields(client, new_shipment):
    s = new_shipment()
    r = client.get(f"/api/track/{s['ebl_number'].lower()}")
    assert r.status_code == 200
    j = r.json()
    assert j["ebl_number"] == s["ebl_number"]
    assert j["verification"]["valid"] is True
    assert j["origin"]["code"] == "INNSA" and "lat" in j["origin"]
    for k in ("weight_t", "cargo", "consignee", "shipper", "container_no", "doc_hash", "id", "token_id"):
        assert k not in j


def test_track_unknown_404(client):
    assert client.get("/api/track/LCAI-EBL-1999-9999").status_code == 404


# ---------------------------------------------------------------- uploads
def test_upload_rejects_non_pdf(client, new_shipment, shipper_headers):
    s = new_shipment()
    assert _up(client, s["id"], shipper_headers, data=b"hello", ctype="text/plain", name="a.txt").status_code == 415
    assert _up(client, s["id"], shipper_headers, data=b"not a pdf").status_code == 415


def test_upload_rejects_unauthorised(client, new_shipment, carrier_headers, port_headers):
    s = new_shipment()
    assert _up(client, s["id"], carrier_headers).status_code == 403
    assert _up(client, s["id"], port_headers).status_code == 403
    assert client.post(f"/api/shipments/{s['id']}/document", files={"file": ("b.pdf", PDF, "application/pdf")}).status_code == 401


def test_upload_list_download_verify_tamper(client, new_shipment, shipper_headers, consignee_headers):
    s = new_shipment()
    r = _up(client, s["id"], shipper_headers, name="../../evil name.pdf")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["version"] == 1 and d["filename"] == "evil name.pdf" and d["tx_hash"] and d["block_number"]
    assert d["file_hash"].startswith("0x") and len(d["file_hash"]) == 66

    # second version
    d2 = _up(client, s["id"], shipper_headers, data=PDF + b"%v2\n").json()
    assert d2["version"] == 2 and d2["file_hash"] != d["file_hash"]

    lst = client.get(f"/api/shipments/{s['id']}/documents", headers=consignee_headers).json()
    assert [x["version"] for x in lst] == [2, 1]

    dl = client.get(f"/api/shipments/{s['id']}/documents/{d['id']}/download", headers=consignee_headers)
    assert dl.status_code == 200 and dl.content == PDF
    assert client.get(f"/api/shipments/{s['id']}/documents/{d['id']}/download").status_code == 401

    # appears in custody chain; overall shipment verification stays valid; status unchanged
    full = client.get(f"/api/shipments/{s['id']}", headers=admin_auth(client)).json()
    assert full["status"] == "booked"
    assert any(e["event_type"] == "document_uploaded" and d["file_hash"] in e["notes"] for e in full["events"])
    assert client.get(f"/api/shipments/{s['id']}/verify", headers=admin_auth(client)).json()["valid"] is True

    v = client.get(f"/api/shipments/{s['id']}/documents/{d['id']}/verify", headers=consignee_headers).json()
    assert v["valid"] is True and v["anchored_hash"] == d["file_hash"] == v["file_hash"]

    # check endpoint
    ok = client.post(f"/api/shipments/{s['id']}/documents/check", files={"file": ("x.pdf", PDF, "application/pdf")},
                     headers=consignee_headers).json()
    assert ok["authentic"] is True and ok["matched_version"] == 1
    bad = client.post(f"/api/shipments/{s['id']}/documents/check",
                      files={"file": ("x.pdf", PDF + b"%altered", "application/pdf")}, headers=consignee_headers).json()
    assert bad["authentic"] is False

    # tamper with the stored file on disk
    path = documents.UPLOAD_DIR / s["ebl_number"] / f"{d['file_hash'][2:]}.pdf"
    path.write_bytes(PDF + b"%tampered")
    v = client.get(f"/api/shipments/{s['id']}/documents/{d['id']}/verify", headers=consignee_headers).json()
    assert v["valid"] is False and v["file_hash"] != v["anchored_hash"]


def test_upload_by_admin_and_holder(client, new_shipment, admin_headers):
    s = new_shipment()
    assert _up(client, s["id"], admin_headers).status_code == 200
    tr = client.get(f"/api/track/{s['ebl_number']}").json()
    assert tr["timeline"][-1]["event_type"] == "document_uploaded"

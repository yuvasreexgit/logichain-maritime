"""DEMO: act like a dishonest insider who edits the database directly, without going through the app.

This is what a database administrator (or an attacker who got into the server) could do: change a stored
Bill of Lading field with plain SQL. The app is NOT involved, so nothing is written to the blockchain.
Afterwards, "Verify on blockchain" in the app recomputes the record's Keccak-256 hash and shows the mismatch.

Usage (from the backend folder):
    uv run python scripts/insider_edit.py LCAI-EBL-2026-0025 weight_t 19.6     # tamper
    uv run python scripts/insider_edit.py LCAI-EBL-2026-0025 weight_t 24.5     # put the true value back
    uv run python scripts/insider_edit.py LCAI-EBL-2026-0025                   # just show the stored row
"""
import sqlite3
import sys
from pathlib import Path

DB = Path(__file__).resolve().parent.parent / "logichain.db"
EDITABLE = {"weight_t": float, "cargo": str, "consignee": str, "container_no": str, "teu": int}


def main() -> None:
    if len(sys.argv) not in (2, 4):
        print(__doc__)
        sys.exit(1)
    ebl = sys.argv[1]
    con = sqlite3.connect(DB)
    row = con.execute("SELECT ebl_number, cargo, weight_t, teu, container_no, consignee, current_holder "
                      "FROM shipments WHERE ebl_number = ?", (ebl,)).fetchone()
    if not row:
        print(f"No shipment {ebl} in {DB.name}")
        sys.exit(1)
    cols = ["ebl_number", "cargo", "weight_t", "teu", "container_no", "consignee", "current_holder"]
    print("Stored row now:", dict(zip(cols, row)))
    if len(sys.argv) == 4:
        field, raw = sys.argv[2], sys.argv[3]
        if field not in EDITABLE:
            print(f"Field must be one of {sorted(EDITABLE)}")
            sys.exit(1)
        value = EDITABLE[field](raw)
        con.execute(f"UPDATE shipments SET {field} = ? WHERE ebl_number = ?", (value, ebl))
        con.commit()
        print(f"SQL executed: UPDATE shipments SET {field} = {value!r} WHERE ebl_number = '{ebl}'")
        print("Nothing was sent to the blockchain. Now click 'Verify on blockchain' in the app.")
    con.close()


if __name__ == "__main__":
    main()

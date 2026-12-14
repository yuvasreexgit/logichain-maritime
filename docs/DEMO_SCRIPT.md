# Live demo script: one real shipment, start to finish (about 8 minutes)

**The story you tell:** *"Konkan Exports in Navi Mumbai is selling one container of basmati rice to Maasvlakte Imports in Rotterdam.
Let me show how LogiChain handles that shipment, from planning the voyage to catching fraud."*

Before the viva, open **two browser windows** side by side, or one normal window and one incognito window, so you can be two companies at once:
- **Window A:** log in as `shipper` / `logichain123` (Konkan Exports Ltd, the seller).
- **Window B:** log in as `carrier` / `logichain123` (Oceanic Lines, the shipping line). Later you'll log in here as `consignee` (the buyer).

Keep the folder `logichain-maritime\demo` open in File Explorer. It holds **BL_genuine.pdf** and **BL_forged.pdf**.

---

## Step 1: Plan the voyage (Window A, 1.5 min)

**Route Optimizer** → From **Nhava Sheva (INNSA)**, To **Rotterdam (NLRTM)**, container ship, 14,000 TEU, speed 16 kn, objective **Balanced** → *Optimize*.

**Say:** "The system finds real sea lanes. Via Suez is shorter, but canal fees and the Red Sea war-risk premium make it costlier and riskier. Via the Cape is longer but cheaper. It also checks **today's live wave and wind forecast** along the route."
Point at the **Live sea conditions along this route** card (highest waves, wind, and the extra hours the weather adds).

## Step 2: Predict the arrival (Window A, 1.5 min)

**Delay & ETA prediction** → the **Real-data ETA model** tab.

**Say:** "First, the honest part: this model was trained on **real ship-tracking data** from the Danish Maritime Authority and tested on days it never saw. Its typical error is **58 minutes**, half of the simple distance ÷ speed method."
In **Replay a real arrival**, pick a ship. **Say:** "This is a real cargo ship approaching port. The solid line is the time it really had left, and our model's dots stay close to it."

Then open the **Ocean voyage scenarios** tab: Nhava Sheva → Rotterdam, departure date **4 days from today**, keep weather on *auto* → **Predict delay**.

**Say:** "For long ocean voyages I use a scenario model. It takes the **live weather forecast** for the route, shown here, and explains *why* the ship may be late, factor by factor. It gives a range, not just one number."

## Step 3: Book the shipment = issue the electronic Bill of Lading (Window A, 1 min)

**Shipments (eBL)** → **New shipment**, and type exactly:

| Field | Value |
|---|---|
| Container no. | `MSKU7310426` |
| Cargo | `Basmati rice, 1,000 bags` |
| Cargo type | Dry |
| Weight (t) | `24.5` |
| TEU | `1` |
| Consignee | `Maasvlakte Imports BV` |
| Vessel | MV Ocean Pioneer |
| From / To | Nhava Sheva → Rotterdam |

→ Create. Open the new shipment (it gets a number like **LCAI-EBL-2026-0025**; write it down).

**Say:** "Creating the shipment issued an **electronic Bill of Lading as a token on the blockchain**. Only a Keccak-256 fingerprint of the document goes on-chain; the full details stay in our database."
Show the **token ID / transaction hash**, and the **Open public tracking page** button (anyone with the link can track the cargo without logging in).

Then in **Bill of Lading document**, upload **`BL_genuine.pdf`**. **Say:** "The signed B/L PDF is fingerprinted, and that fingerprint is also recorded on the blockchain."

## Step 4: Move the cargo = custody events (Window B, carrier, 1 min)

Open the same shipment (Shipments → click it). In **Record custody event**:
1. `Gate in` at `Nhava Sheva`
2. `Loaded` at `Nhava Sheva`
3. `In transit` at `Arabian Sea`

**Say:** "Each step is written to the blockchain by the company that performed it, so the custody chain shows who did what and when."

**Rule check:** try to record `Booked` again. It's **refused** ("Status cannot go back"). **Say:** "Nobody can rewind a shipment's history, neither the API nor the smart contract."

## Step 5: Sell the cargo = transfer the title (Window A, shipper, 45 s)

**Transfer eBL title** → to **Maasvlakte Imports BV** → Transfer.

**Say:** "The buyer has paid, so the seller endorses the Bill of Lading to them. Ownership of the cargo moves on the blockchain."
Click Transfer again: it now says **"You are not the holder"**. **Say:** "The seller no longer owns it, so the contract won't let them sell it twice."

## Step 6: Catch fraud #1, a forged document (Window B, log in as `consignee`, 45 s)

Someone emails the buyer a "corrected" B/L with the weight changed from 24.5 t to 19.6 t, to cut import duty. Open the shipment → **Bill of Lading document** → **Check a file** → choose **`BL_forged.pdf`**.
Result: **"Altered or unknown"**. Then check **`BL_genuine.pdf`**: **"Authentic, matches v1 (block #…)"**.

**Say:** "The two PDFs look almost identical, but one changed number changes the whole fingerprint. The blockchain holds the genuine fingerprint, so the forgery is caught in a second."

## Step 7: Catch fraud #2, an insider edits the database (terminal, 1 min)

**Say:** "Now the worst case: someone with access to our own server changes the record directly in the database, not through the website."

In a terminal (in the `backend` folder), using your eBL number:
```
uv run python scripts/insider_edit.py LCAI-EBL-2026-0025 weight_t 19.6
```
It prints the SQL it ran: plain SQL, no app, nothing sent to the blockchain.
In the browser, open the shipment → **Verify on blockchain** → ❌ **document hash mismatch**, and the custody chain shows the break.

**Say:** "The database says 19.6 t now, but its fingerprint no longer matches the one on the blockchain, so the tampering is detected. A normal database alone could not prove this, because whoever changed the data could also change the log."

Put it back:
```
uv run python scripts/insider_edit.py LCAI-EBL-2026-0025 weight_t 24.5
```
**Verify** again → ✅ valid.

## Step 8: Wrap up (30 s)

**Blockchain Ledger** page: every transaction you just made is listed in blocks. **Say:** "Everything I did in this demo is here: the issue, the custody events, the title transfer and the document, all anchored and verifiable."

---

### If something goes wrong
- **Page says "Backend offline":** in the backend terminal press Ctrl+C, then run `uv run task dev`.
- **Blockchain badge shows "simulated":** the Hardhat terminal was closed. Start it (`npx hardhat node` in `blockchain`), then restart the backend. It re-anchors everything automatically.
- **Live AIS / weather card shows an error:** the internet is slow; say "this card uses a live public feed", and continue. Everything else works offline.
- **The shipment number is different** (for example 0026, if you practised first): use whatever number the page shows in the `insider_edit` command.

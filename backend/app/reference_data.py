"""Static reference data: major container ports, demo fleet, demo organisations.

Port congestion indices / average waiting times are representative values inspired by
public port-performance reports (e.g. World Bank CPPI, Sea-Intelligence) and are refreshed
by the live simulation with a small daily wave.
"""

# code, name, country, lat, lon, congestion_index (0..1), avg_wait_h
PORTS = [
    ("CNSHA", "Shanghai", "China", 31.23, 121.80, 0.62, 30.0),
    ("SGSIN", "Singapore", "Singapore", 1.26, 103.84, 0.48, 20.0),
    ("CNNGB", "Ningbo-Zhoushan", "China", 29.87, 122.10, 0.55, 26.0),
    ("KRPUS", "Busan", "South Korea", 35.08, 129.05, 0.35, 14.0),
    ("HKHKG", "Hong Kong", "China", 22.30, 114.17, 0.30, 12.0),
    ("JPTYO", "Tokyo", "Japan", 35.60, 139.80, 0.25, 10.0),
    ("INNSA", "Nhava Sheva (JNPT)", "India", 18.95, 72.95, 0.52, 22.0),
    ("INMUN", "Mundra", "India", 22.74, 69.70, 0.40, 16.0),
    ("INMAA", "Chennai", "India", 13.10, 80.30, 0.45, 18.0),
    ("LKCMB", "Colombo", "Sri Lanka", 6.95, 79.84, 0.50, 20.0),
    ("AEJEA", "Jebel Ali", "UAE", 25.01, 55.06, 0.38, 15.0),
    ("EGPSD", "Port Said", "Egypt", 31.26, 32.30, 0.44, 18.0),
    ("NLRTM", "Rotterdam", "Netherlands", 51.95, 4.05, 0.42, 17.0),
    ("DEHAM", "Hamburg", "Germany", 53.54, 9.95, 0.58, 28.0),
    ("BEANR", "Antwerp-Bruges", "Belgium", 51.27, 4.33, 0.40, 16.0),
    ("ESALG", "Algeciras", "Spain", 36.13, -5.43, 0.28, 10.0),
    ("GBFXT", "Felixstowe", "United Kingdom", 51.95, 1.35, 0.46, 19.0),
    ("USNYC", "New York / New Jersey", "USA", 40.67, -74.05, 0.47, 20.0),
    ("USLAX", "Los Angeles", "USA", 33.73, -118.26, 0.55, 26.0),
    ("BRSSZ", "Santos", "Brazil", -23.98, -46.30, 0.50, 24.0),
    ("ZADUR", "Durban", "South Africa", -29.87, 31.03, 0.66, 40.0),
]
PORT_INDEX = {p[0]: p for p in PORTS}

# id, imo, name, type, teu, age, service speed, origin, destination, phase
FLEET = [
    (1, "9811000", "MV Ocean Pioneer", "container", 14000, 6, 17.5, "INNSA", "NLRTM", 0.35),
    (2, "9795611", "MV Coral Navigator", "container", 18300, 4, 16.5, "CNSHA", "NLRTM", 0.62),
    (3, "9708473", "MV Pacific Meridian", "container", 13100, 9, 18.0, "CNSHA", "USLAX", 0.20),
    (4, "9632155", "MV Indus Star", "container", 8500, 12, 17.0, "INMUN", "AEJEA", 0.55),
    (5, "9461867", "MV Bengal Trader", "container", 4250, 15, 16.0, "INMAA", "SGSIN", 0.10),
    (6, "9893890", "MV Atlantic Crest", "container", 15000, 3, 17.0, "NLRTM", "USNYC", 0.45),
    (7, "9744001", "MV Han River", "container", 11000, 7, 18.5, "KRPUS", "USLAX", 0.75),
    (8, "9352200", "MT Gulf Horizon", "tanker", 0, 14, 14.0, "AEJEA", "SGSIN", 0.30),
    (9, "9580212", "MV Cape Endeavour", "bulker", 0, 11, 13.5, "BRSSZ", "CNSHA", 0.50),
    (10, "9815343", "MV Frost Carrier", "reefer", 1200, 8, 19.0, "BRSSZ", "NLRTM", 0.15),
    (11, "9690012", "MV Lanka Express", "container", 6600, 10, 17.0, "LKCMB", "DEHAM", 0.68),
    (12, "9776418", "MV Zulu Spirit", "container", 9400, 9, 16.5, "ZADUR", "SGSIN", 0.40),
    (13, "9839179", "MV Jade Dragon", "container", 20000, 2, 16.0, "CNNGB", "ESALG", 0.28),
    (14, "9454448", "MV Hudson Bay", "container", 10000, 13, 17.5, "USNYC", "INNSA", 0.82),
]

# username, role, organisation, hardhat account index
USERS = [
    ("admin", "admin", "LogiChain Ops", 0),
    ("shipper", "shipper", "Konkan Exports Ltd", 1),
    ("carrier", "carrier", "Oceanic Lines", 2),
    ("port", "port", "Western Gateway Terminals", 3),
    ("consignee", "consignee", "Maasvlakte Imports BV", 4),
]
DEMO_PASSWORD = "logichain123"

# Extra trading parties that can hold an eBL (banks, traders) — each gets a Hardhat account.
EXTRA_ORGS = [
    ("Meridian Trade Bank", 5),
    ("Global Commodities Trading SA", 6),
    ("Shenzhen Electronics Co", 7),
    ("Pacific Retail Group Inc", 8),
    ("Hamburg Food Distributors GmbH", 9),
]

# Well-known Hardhat / Anvil default dev accounts (mnemonic "test test ... junk").
# These keys are PUBLIC and only for local development chains.
HARDHAT_ACCOUNTS = [
    ("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"),
    ("0x70997970C51812dc3A010C7d01b50e0d17dc79C8", "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"),
    ("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"),
    ("0x90F79bf6EB2c4f870365E785982E1f101E93b906", "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"),
    ("0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65", "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a"),
    ("0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc", "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba"),
    ("0x976EA74026E726554dB657fA54763abd0C3a0aa9", "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e"),
    ("0x14dC79964da2C08b23698B3D3cc7Ca32193d9955", "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356"),
    ("0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f", "0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97"),
    ("0xa0Ee7A142d267C1f36714E4a8F75612F20a79720", "0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6"),
]

SHIPMENT_STATUSES = [
    "booked", "gate_in", "loaded", "in_transit", "transshipment",
    "discharged", "customs_cleared", "delivered",
]

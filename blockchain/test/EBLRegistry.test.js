const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("EBLRegistry", function () {
  let registry, admin, shipper, carrier, bank, consignee, outsider;
  const docHash = ethers.keccak256(ethers.toUtf8Bytes("LCAI-EBL-TEST-0001|Basmati Rice|22.5t"));

  beforeEach(async () => {
    [admin, shipper, carrier, bank, consignee, outsider] = await ethers.getSigners();
    registry = await (await ethers.getContractFactory("EBLRegistry")).deploy();
    for (const [s, n] of [[shipper, "Shipper"], [carrier, "Carrier"], [bank, "Bank"], [consignee, "Consignee"]]) {
      await registry.registerParticipant(s.address, n, true);
    }
  });

  it("issues an eBL with an anchored document hash", async () => {
    await expect(registry.connect(shipper).issue("LCAI-EBL-TEST-0001", docHash, shipper.address))
      .to.emit(registry, "EblIssued")
      .withArgs(1, "LCAI-EBL-TEST-0001", docHash, shipper.address, shipper.address);
    const e = await registry.getEbl(1);
    expect(e.docHash).to.equal(docHash);
    expect(e.holder).to.equal(shipper.address);
    expect(await registry.verifyDocument(1, docHash)).to.equal(true);
    expect(await registry.verifyDocument(1, ethers.ZeroHash)).to.equal(false);
  });

  it("rejects duplicate eBL numbers and non-participants", async () => {
    await registry.connect(shipper).issue("LCAI-EBL-TEST-0001", docHash, shipper.address);
    await expect(registry.connect(shipper).issue("LCAI-EBL-TEST-0001", docHash, shipper.address))
      .to.be.revertedWithCustomError(registry, "DuplicateEbl");
    await expect(registry.connect(outsider).issue("X-1", docHash, outsider.address))
      .to.be.revertedWithCustomError(registry, "NotParticipant");
  });

  it("records an append-only custody trail", async () => {
    await registry.connect(shipper).issue("LCAI-EBL-TEST-0001", docHash, shipper.address);
    const h = ethers.keccak256(ethers.toUtf8Bytes("loaded@INNSA"));
    await expect(registry.connect(carrier).recordEvent(1, 2, h, "Nhava Sheva"))
      .to.emit(registry, "CustodyRecorded");
    const ev = await registry.custodyEventAt(1, 0);
    expect(ev.status).to.equal(2);
    expect(ev.dataHash).to.equal(h);
    expect(ev.actor).to.equal(carrier.address);
    expect((await registry.getEbl(1)).eventCount).to.equal(1);
    await expect(registry.connect(carrier).recordEvent(1, 9, h, "x"))
      .to.be.revertedWithCustomError(registry, "InvalidStatus");
  });

  it("only the current holder can transfer title (endorsement chain)", async () => {
    await registry.connect(shipper).issue("LCAI-EBL-TEST-0001", docHash, shipper.address);
    await expect(registry.connect(carrier).transferTitle(1, carrier.address))
      .to.be.revertedWithCustomError(registry, "NotHolder");
    await registry.connect(shipper).transferTitle(1, bank.address);
    await registry.connect(bank).transferTitle(1, consignee.address);
    expect((await registry.getEbl(1)).holder).to.equal(consignee.address);
  });

  it("freezes the eBL after surrender on delivery", async () => {
    await registry.connect(shipper).issue("LCAI-EBL-TEST-0001", docHash, consignee.address);
    await registry.connect(consignee).surrender(1);
    await expect(registry.connect(carrier).recordEvent(1, 7, docHash, "Rotterdam"))
      .to.be.revertedWithCustomError(registry, "EblClosed");
  });
  it("custody status only moves forward (except leaving a transshipment port)", async () => {
    await registry.connect(shipper).issue("LCAI-EBL-TEST-0001", docHash, shipper.address);
    const h = ethers.keccak256(ethers.toUtf8Bytes("x"));
    await registry.connect(carrier).recordEvent(1, 3, h, "at sea");        // in transit
    await registry.connect(carrier).recordEvent(1, 4, h, "Colombo");       // transshipment
    await registry.connect(carrier).recordEvent(1, 3, h, "at sea again");  // allowed: 4 -> 3
    await registry.connect(carrier).recordEvent(1, 5, h, "Rotterdam");     // discharged
    await expect(registry.connect(carrier).recordEvent(1, 0, h, "back to booked?"))
      .to.be.revertedWithCustomError(registry, "InvalidStatus");
  });

  it("rejects a title transfer to the zero address", async () => {
    await registry.connect(shipper).issue("LCAI-EBL-TEST-0001", docHash, shipper.address);
    await expect(registry.connect(shipper).transferTitle(1, ethers.ZeroAddress))
      .to.be.revertedWithCustomError(registry, "ZeroAddress");
  });
});

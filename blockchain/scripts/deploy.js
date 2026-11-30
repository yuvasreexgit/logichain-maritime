// Deploys EBLRegistry to the running Hardhat node, registers the demo organisations as
// permissioned participants and writes address + ABI for the FastAPI backend.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

const ORGS = [
  // [hardhat account index, organisation]
  [1, "Konkan Exports Ltd"],
  [2, "Oceanic Lines"],
  [3, "Western Gateway Terminals"],
  [4, "Maasvlakte Imports BV"],
  [5, "Meridian Trade Bank"],
  [6, "Global Commodities Trading SA"],
  [7, "Shenzhen Electronics Co"],
  [8, "Pacific Retail Group Inc"],
  [9, "Hamburg Food Distributors GmbH"],
];

async function main() {
  const signers = await hre.ethers.getSigners();
  const Registry = await hre.ethers.getContractFactory("EBLRegistry");
  const registry = await Registry.deploy();
  await registry.waitForDeployment();
  const address = await registry.getAddress();
  console.log(`EBLRegistry deployed to ${address}`);

  for (const [i, name] of ORGS) {
    const tx = await registry.registerParticipant(signers[i].address, name, true);
    await tx.wait();
    console.log(`  registered ${name.padEnd(32)} ${signers[i].address}`);
  }

  const artifact = await hre.artifacts.readArtifact("EBLRegistry");
  const out = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(
    path.join(out, "localhost.json"),
    JSON.stringify({ address, chainId: 31337, deployedAt: new Date().toISOString(), abi: artifact.abi }, null, 2)
  );
  console.log("Deployment written to blockchain/deployments/localhost.json");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

@echo off
REM LogiChain AI - local Ethereum (Hardhat) node on http://127.0.0.1:8545
REM The backend auto-deploys the EBLRegistry contract when it starts.
cd /d "%~dp0blockchain"
if not exist node_modules call npm install
call npx hardhat compile
call npx hardhat node

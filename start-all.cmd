@echo off
REM Starts blockchain node, backend and frontend in three windows, then opens the browser.
cd /d "%~dp0"
start "LogiChain - Blockchain" cmd /k start-chain.cmd
timeout /t 8 /nobreak >nul
start "LogiChain - Backend" cmd /k start-backend.cmd
start "LogiChain - Frontend" cmd /k start-frontend.cmd
timeout /t 12 /nobreak >nul
start http://localhost:5173

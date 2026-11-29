@echo off
REM LogiChain AI - React dashboard on http://localhost:5173
cd /d "%~dp0frontend"
if not exist node_modules call npm install
call npm run dev

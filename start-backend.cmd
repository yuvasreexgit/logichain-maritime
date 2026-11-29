@echo off
REM LogiChain AI - FastAPI backend (http://localhost:8000, docs at /docs)
cd /d "%~dp0backend"
if not exist .venv (
  echo Creating Python 3.12 virtual environment...
  py -3.12 -m venv .venv || python -m venv .venv
  .venv\Scripts\python -m pip install -r requirements.txt
)
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

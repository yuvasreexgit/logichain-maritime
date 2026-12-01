@echo off
REM LogiChain AI - FastAPI backend (http://localhost:8000, docs at /docs)
cd /d "%~dp0backend"
if not exist .venv (
  echo Creating Python 3.12 virtual environment...
  py -3.12 -m venv .venv || python -m venv .venv
  .venv\Scripts\python -m pip install -r requirements.txt
)
REM Google sign-in (OAuth client ID is public; it is also visible in the browser)
if not defined GOOGLE_CLIENT_ID set GOOGLE_CLIENT_ID=781932751905-iob1i35r8b995lfso2thiav67olad9no.apps.googleusercontent.com
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

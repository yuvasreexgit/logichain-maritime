"""LogiChain AI — Maritime Edition · FastAPI application."""
import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import CORS_ORIGINS
from .db import Base, SessionLocal, engine
from .routers.api import router
from .routers.auth_ext import router as auth_router
from .routers.inventory import router as inventory_router
from .routers.documents import router as documents_router
from .routers.insights import router as insights_router
from .routers.live import router as live_router
from .routers.predict_real import router as predict_real_router
from .seed import seed
from .services import demand, eta_model, ledger, routing

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("logichain")


def _warm():
    """Pre-compute caches in the background so the first UI requests are fast."""
    try:
        routing.optimize("INNSA", "NLRTM")
        for lane in demand.lanes():
            demand.forecast(lane["lane"], 12)
    except Exception as e:  # pragma: no cover
        log.warning("warm-up failed: %s", e)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    eta_model.model_info()  # trains the model on first run if missing
    ledger.init_ledger()
    with SessionLocal() as db:
        if seed(db):
            log.info("Seeded demo data")
        ledger.resync(db)
    threading.Thread(target=_warm, daemon=True).start()
    log.info("LogiChain AI ready — ledger: %s", ledger.get_ledger().mode)
    yield


app = FastAPI(
    title="LogiChain AI — Maritime Edition",
    description="Intelligent maritime supply-chain platform: AI delay prediction, voyage optimization, "
                "demand forecasting and blockchain electronic Bills of Lading.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(router)
app.include_router(auth_router)
app.include_router(inventory_router)
app.include_router(documents_router)
app.include_router(insights_router)
app.include_router(live_router)
app.include_router(predict_real_router)


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok", "ledger": ledger.get_ledger().mode}

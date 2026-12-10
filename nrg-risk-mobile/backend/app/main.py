import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app import models  # noqa: F401
from app.database import Base, SessionLocal, engine
from app.routers import auth, energy, forecast, risk
from app.seed import seed_if_empty
from app.routers import auth, energy, forecast, risk, assistant

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)

    try:
        with SessionLocal() as db:
            seed_if_empty(db)
    except Exception:
        logger.exception("seed failed (server continues)")

    yield


app = FastAPI(title="NRG Risk API", lifespan=lifespan)

app.include_router(auth.router)
app.include_router(energy.router)
app.include_router(forecast.router)
app.include_router(risk.router)
app.include_router(assistant.router)

@app.get("/health")
def health():
    return {"status": "ok"}
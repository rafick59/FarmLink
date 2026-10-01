from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.internal import router as internal_router
from app.api.router import api_router
from app.core.cache import close_redis
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.database.session import engine
from app.mqtt.client import mqtt_client
from app.services.camera_notification_worker import camera_notification_worker
from app.services.development_seed import ensure_development_administrator
from app.services.reminder_worker import reminder_worker
from app.services.sync_service import cloud_sync_worker
from app.websocket.routes import router as websocket_router

settings = get_settings()
configure_logging(settings.APP_ENV)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await ensure_development_administrator()
    await mqtt_client.connect()
    await cloud_sync_worker.start()
    await reminder_worker.start()
    await camera_notification_worker.start()
    yield
    await camera_notification_worker.stop()
    await reminder_worker.stop()
    await cloud_sync_worker.stop()
    await mqtt_client.disconnect()
    await close_redis()
    await engine.dispose()


app = FastAPI(title=settings.APP_NAME, debug=settings.DEBUG, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)
app.include_router(websocket_router)
# Service to service, outside /api: nginx never exposes it.
app.include_router(internal_router)

from fastapi import APIRouter

from app.core.config import get_settings

router = APIRouter()


@router.get("/health")
async def healthcheck() -> dict[str, str]:
    settings = get_settings()
    return {"app": settings.APP_NAME, "environment": settings.APP_ENV, "status": "ok"}

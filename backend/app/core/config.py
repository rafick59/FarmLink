from __future__ import annotations

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "FarmPulse"
    APP_ENV: Literal["development", "test", "production"] = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = "change-me"
    # Session tokens are signed with RS256: FarmLink keeps the private key, the other farm
    # services (cameras…) get the public one. One-line PEM, see app/core/jwt_keys.py.
    JWT_PRIVATE_KEY: str | None = None
    JWT_PUBLIC_KEY: str | None = None
    JWT_ISSUER: str = "farmlink"
    # The other farm services. FarmLink asks the camera service before deleting a sector;
    # the camera service calls /internal/* with this token.
    CAMERA_SERVICE_URL: str | None = "http://localhost:8100"
    INTERNAL_SERVICE_TOKEN: str | None = None
    # The key every ESP32 collar sends (X-Collar-Token) with its reports over WiFi.
    # Not set → the collars' messages are refused (503).
    COLLAR_INGEST_TOKEN: str | None = None
    # NATS (bus between the farm services): the camera notifier's notifications (entrée /
    # sortie) are read here and delivered to the people. Not set → nothing is read.
    NATS_URL: str | None = None
    NATS_USER: str | None = None
    NATS_PASSWORD: str | None = None
    NOTIFICATION_STREAM: str = "NOTIFICATIONS"
    NOTIFICATION_DURABLE: str = "farmlink-notifications"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    INVITATION_EXPIRE_DAYS: int = 7
    DEVELOPMENT_ADMIN_EMAIL: str | None = "admin@farmpulse.dev"
    DEVELOPMENT_ADMIN_PASSWORD: str | None = "FarmPulse123!"

    DATABASE_URL: str = "postgresql+asyncpg://farmpulse_user:change-me@localhost:5432/farmpulse"
    DEPLOYMENT_ROLE: Literal["farm", "cloud"] = "farm"
    FARM_SITE_ID: str = "farm-local"
    CLOUD_SYNC_API_URL: str | None = None
    CLOUD_SYNC_TOKEN: str | None = None
    CLOUD_SYNC_INTERVAL_SECONDS: int = 30
    CLOUD_SYNC_BATCH_SIZE: int = 100
    REDIS_URL: str = "redis://localhost:6379/0"
    IOT_MESSAGE_DEDUPLICATION_TTL_SECONDS: int = 3600

    MQTT_HOST: str = "localhost"
    MQTT_PORT: int = 1883
    MQTT_USERNAME: str | None = "farmpulse"
    MQTT_PASSWORD: str | None = "change-me"
    SERPAPI_API_KEY: str | None = None

    ESP32_OFFLINE_TIMEOUT_SECONDS: int = 120

    # Uploaded and generated files (relative paths are resolved from the working directory).
    MEDIA_ROOT: str = "media"
    MAX_UPLOAD_MB: int = 10
    # The farm map's background image (plan, drone photo): sent up to MAP_BACKGROUND_MAX_MB
    # (keep nginx's client_max_body_size above it), refused beyond MAP_BACKGROUND_MAX_PIXELS,
    # shrunk to MAP_BACKGROUND_MAX_SIDE and kept in WebP (aiming at MAP_BACKGROUND_TARGET_MB),
    # in MAP_BACKGROUND_DIR (never served by nginx). The last MAP_BACKGROUND_KEEP versions stay.
    MAP_BACKGROUND_MAX_MB: int = 25
    MAP_BACKGROUND_MAX_PIXELS: int = 100_000_000
    MAP_BACKGROUND_MAX_SIDE: int = 6000
    MAP_BACKGROUND_WEBP_QUALITY: int = 85
    MAP_BACKGROUND_TARGET_MB: int = 3
    MAP_BACKGROUND_DIR: str = "media/map-backgrounds"
    MAP_BACKGROUND_KEEP: int = 5
    # Profile photos: sent up to AVATAR_MAX_MB, cropped square to AVATAR_SIDE pixels, kept in
    # WebP without any metadata under MEDIA_ROOT/avatars (never served by nginx).
    AVATAR_MAX_MB: int = 12
    AVATAR_SIDE: int = 512
    # Windows only: folder of the Pango DLLs (e.g. C:/msys64/mingw64/bin); auto-detected if empty.
    WEASYPRINT_DLL_DIRECTORIES: str | None = None
    # Web Push (phone notifications when the app is closed). Empty = off; the app still
    # notifies in the bell and on open screens. Keys: python -m app.services.push_service
    VAPID_PUBLIC_KEY: str | None = None
    VAPID_PRIVATE_KEY: str | None = None
    VAPID_SUBJECT: str = "mailto:admin@farm.local"
    RASPBERRY_OFFLINE_TIMEOUT_SECONDS: int = 180
    LORA_NODE_OFFLINE_TIMEOUT_SECONDS: int = 300

    POOR_RSSI_THRESHOLD: int = -110
    POOR_SNR_THRESHOLD: int = -10
    ROUTE_SWITCH_ALERT_THRESHOLD: int = 20
    ROUTE_SWITCH_WINDOW_MINUTES: int = 10

    CORS_ORIGINS: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:5173"]
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()

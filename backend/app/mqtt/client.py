from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

import aiomqtt

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class MQTTClient:
    def __init__(self) -> None:
        self._client: aiomqtt.Client | None = None
        self._listener_task: asyncio.Task[None] | None = None

    async def connect(self) -> None:
        settings = get_settings()
        try:
            self._client = aiomqtt.Client(
                hostname=settings.MQTT_HOST,
                port=settings.MQTT_PORT,
                username=settings.MQTT_USERNAME,
                password=settings.MQTT_PASSWORD,
            )
            await self._client.__aenter__()
            await self._client.subscribe("gofarm/#")
            await self._client.subscribe("farmpulse/#")
            self._listener_task = asyncio.create_task(self._consume_messages())
        except Exception as exc:
            logger.warning("MQTT connection unavailable during startup: %s", exc)
            self._client = None

    async def disconnect(self) -> None:
        if self._listener_task is not None:
            self._listener_task.cancel()
            try:
                await self._listener_task
            except asyncio.CancelledError:
                pass
            self._listener_task = None
        if self._client is not None:
            await self._client.__aexit__(None, None, None)
            self._client = None

    async def publish_json(self, topic: str, payload: dict[str, Any]) -> None:
        if self._client is None:
            raise RuntimeError("MQTT client is not connected")
        await self._client.publish(topic, payload=json.dumps(payload).encode("utf-8"))

    async def _consume_messages(self) -> None:
        if self._client is None:
            return
        from app.database.session import async_session
        from app.schemas.telemetry import IoTMessage
        from app.services.telemetry_service import TelemetryService

        async for message in self._client.messages:
            try:
                payload = json.loads(message.payload.decode("utf-8"))
                topic = str(message.topic)
                self._enrich_payload_from_topic(payload, topic)
                async with async_session() as session:
                    await TelemetryService(session).ingest(IoTMessage.model_validate(payload))
            except Exception as exc:
                logger.warning("IoT message rejected: %s", exc)

    @staticmethod
    def _enrich_payload_from_topic(payload: dict[str, Any], topic: str) -> None:
        parts = topic.split("/")
        if (
            len(parts) == 7
            and parts[0] == "farmpulse"
            and parts[2] == "gateways"
            and parts[4] == "devices"
        ):
            payload.setdefault("farm_id", parts[1])
            payload.setdefault("lora_node_id", parts[3])
            payload.setdefault("device_id", parts[5])
            payload.setdefault("message_type", parts[6])
        elif topic.endswith("/location"):
            payload.setdefault("message_type", "location")
        elif topic.endswith("/status"):
            payload.setdefault("message_type", "status")


mqtt_client = MQTTClient()

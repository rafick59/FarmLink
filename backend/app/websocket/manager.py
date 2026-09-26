from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

from fastapi import WebSocket


@dataclass
class _Connection:
    farm_ids: set[UUID] | None  # None: every farm (system administrator)
    user_id: UUID | None


class WebSocketConnectionManager:
    def __init__(self) -> None:
        self.active_connections: dict[WebSocket, _Connection] = {}

    async def connect(
        self, websocket: WebSocket, farm_ids: set[UUID] | None, user_id: UUID | None = None
    ) -> None:
        await websocket.accept()
        self.active_connections[websocket] = _Connection(farm_ids, user_id)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.pop(websocket, None)

    async def _send(self, websocket: WebSocket, payload: dict[str, object]) -> None:
        try:
            await websocket.send_json(payload)
        except Exception:  # a phone that went away: forget it
            self.disconnect(websocket)

    async def broadcast(self, payload: dict[str, object]) -> None:
        for connection in list(self.active_connections):
            await self._send(connection, payload)

    async def broadcast_farm(self, farm_id: UUID, payload: dict[str, object]) -> None:
        for websocket, connection in list(self.active_connections.items()):
            if connection.farm_ids is None or farm_id in connection.farm_ids:
                await self._send(websocket, payload)

    async def send_to_user(self, user_id: UUID, payload: dict[str, object]) -> None:
        """Every open screen of one person (phone, computer…)."""
        for websocket, connection in list(self.active_connections.items()):
            if connection.user_id == user_id:
                await self._send(websocket, payload)


manager = WebSocketConnectionManager()

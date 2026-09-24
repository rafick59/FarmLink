from __future__ import annotations

from uuid import UUID

from fastapi import WebSocket


class WebSocketConnectionManager:
    def __init__(self) -> None:
        self.active_connections: dict[WebSocket, set[UUID] | None] = {}

    async def connect(self, websocket: WebSocket, farm_ids: set[UUID] | None) -> None:
        await websocket.accept()
        self.active_connections[websocket] = farm_ids

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.pop(websocket, None)

    async def broadcast(self, payload: dict[str, object]) -> None:
        for connection in list(self.active_connections):
            await connection.send_json(payload)

    async def broadcast_farm(self, farm_id: UUID, payload: dict[str, object]) -> None:
        for connection, farm_ids in list(self.active_connections.items()):
            if farm_ids is None or farm_id in farm_ids:
                await connection.send_json(payload)


manager = WebSocketConnectionManager()

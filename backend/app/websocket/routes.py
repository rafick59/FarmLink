from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.permissions import is_system_administrator
from app.core.security import decode_token
from app.database.session import async_session
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.repositories.user_repository import UserRepository
from app.websocket.manager import manager

router = APIRouter()


@router.websocket("/ws/v1/events")
async def websocket_events(websocket: WebSocket) -> None:
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=1008)
        return
    try:
        subject = decode_token(token).get("sub")
        if subject is None:
            raise ValueError("Token subject missing")
        async with async_session() as session:
            user = await UserRepository(session).get_by_id(UUID(subject))
            if user is None or not user.is_active:
                raise ValueError("User unavailable")
            farm_ids = (
                None
                if is_system_administrator(user)
                else await FarmPermissionRepository(session).list_viewable_farm_ids(user.id)
            )
    except Exception:
        await websocket.close(code=1008)
        return
    await manager.connect(websocket, farm_ids, user.id)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)

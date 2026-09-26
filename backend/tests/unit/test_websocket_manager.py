from uuid import uuid4

from app.websocket.manager import WebSocketConnectionManager


class FakeSocket:
    def __init__(self, fail: bool = False) -> None:
        self.sent: list[dict] = []
        self.fail = fail

    async def accept(self) -> None:
        return None

    async def send_json(self, payload: dict) -> None:
        if self.fail:
            raise RuntimeError("gone")
        self.sent.append(payload)


async def test_a_notification_reaches_every_screen_of_one_person_only() -> None:
    manager = WebSocketConnectionManager()
    me, someone = uuid4(), uuid4()
    phone, computer, other, gone = FakeSocket(), FakeSocket(), FakeSocket(), FakeSocket(fail=True)
    for socket, user in ((phone, me), (computer, me), (other, someone), (gone, me)):
        await manager.connect(socket, None, user)

    await manager.send_to_user(me, {"type": "notification.created"})

    assert phone.sent == computer.sent == [{"type": "notification.created"}]
    assert other.sent == []
    assert gone not in manager.active_connections  # a dead screen is forgotten

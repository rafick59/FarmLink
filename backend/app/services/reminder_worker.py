"""Morning reminder: « this task is for today », sent once per task from 7 h (Tunis)."""

from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.time import FARM_TIMEZONE
from app.database.session import async_session
from app.models.task import FarmTask, TaskStatus
from app.services.notification_service import notify, publish

logger = logging.getLogger(__name__)

REMINDER_HOUR = 7
CHECK_EVERY_SECONDS = 300


async def send_due_reminders(session: AsyncSession, today: date) -> int:
    """Notify each person of their open tasks due today (once per task and day)."""
    tasks = list(
        await session.scalars(
            select(FarmTask).where(
                FarmTask.due_date == today,
                FarmTask.status != TaskStatus.DONE.value,
                FarmTask.assigned_to.is_not(None),
                or_(FarmTask.reminded_on.is_(None), FarmTask.reminded_on < today),
            )
        )
    )
    notes = []
    for task in tasks:
        task.reminded_on = today
        notes += await notify(
            session,
            farm_id=task.farm_id,
            user_ids=[task.assigned_to],
            kind="TASK_DUE_TODAY",
            data={
                "task_id": task.id,
                "title": task.title,
                "due_date": task.due_date,
                "due_time": task.due_time,
                "priority": task.priority,
            },
            link=f"/tasks?task={task.id}",
        )
    await session.commit()
    await publish(notes)
    return len(notes)


class ReminderWorker:
    def __init__(self) -> None:
        self._task: asyncio.Task[None] | None = None
        self._stop = asyncio.Event()

    async def start(self) -> None:
        if get_settings().APP_ENV == "test":
            return
        self._task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        self._stop.set()
        if self._task is not None:
            await self._task
            self._task = None

    async def _run(self) -> None:
        while not self._stop.is_set():
            now = datetime.now(ZoneInfo(FARM_TIMEZONE))
            if now.hour >= REMINDER_HOUR:
                try:
                    async with async_session() as session:
                        await send_due_reminders(session, now.date())
                except Exception as error:  # the next round tries again
                    logger.warning("Task reminders deferred: %s", error)
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=CHECK_EVERY_SECONDS)
            except TimeoutError:
                pass


reminder_worker = ReminderWorker()

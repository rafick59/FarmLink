"""Generated PDFs (logo, date, unique number), saved automatically as farm documents."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.permissions import READ_ONLY
from app.core.time import FARM_TIMEZONE, farm_today
from app.models.animal import Animal, Esp32Device, Movement
from app.models.business import Alert, ReproductionEvent
from app.models.document import Document, DocumentSource, DocumentType
from app.models.farm import Farm
from app.models.health_records import (
    ClinicalExam,
    Deworming,
    LamenessRecord,
    MastitisRecord,
    Screening,
    Vaccination,
)
from app.models.user import User
from app.models.veterinary import Diagnosis, Treatment, VetVisit
from app.pdf.renderer import render_pdf
from app.schemas.document import DocumentMeta
from app.services.document_service import DocumentService
from app.services.production_service import ProductionService
from app.services.veterinary_service import VeterinaryService, active_watch

MONTHS = (
    "janvier février mars avril mai juin juillet août septembre octobre novembre décembre"
).split()
RECENT = 10  # rows per section on the animal record


def _month_bounds(month: str) -> tuple[date, date]:
    try:
        first = datetime.strptime(month, "%Y-%m").date()
    except ValueError as error:
        raise SpatialRuleViolation("The month is written YYYY-MM") from error
    following = date(first.year + first.month // 12, first.month % 12 + 1, 1)
    return first, following


def _moment(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=ZoneInfo(FARM_TIMEZONE))


class PdfService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.vet = VeterinaryService(session)
        self.documents = DocumentService(session)

    # --- documents ----------------------------------------------------------------------

    async def animal_record(self, animal_id: UUID, user: User) -> Document:
        animal = await self._animal(animal_id, user)
        diagnoses = await self._rows(Diagnosis, animal.id, Diagnosis.diagnosed_at)
        treatments = await self._rows(Treatment, animal.id, Treatment.start_date)
        collar = await self.session.scalar(
            select(Esp32Device.device_identifier).where(
                Esp32Device.animal_id == animal.id, Esp32Device.is_active.is_(True)
            )
        )
        indicators = None
        if animal.sex != "MALE":
            indicators = await ProductionService(self.session).indicators(animal.id, user)
        context = {
            "animal": animal,
            "mother": await self._optional(Animal, animal.mother_id),
            "father": await self._optional(Animal, animal.father_id),
            "collar": collar,
            "watch": await active_watch(self.session, animal.id),
            "withdrawals": self._withdrawals_of(treatments),
            "indicators": indicators,
            "diagnoses": diagnoses[:RECENT],
            "treatments": treatments[:RECENT],
            "vaccinations": (await self._rows(Vaccination, animal.id, Vaccination.administered_on))[
                :RECENT
            ],
            "movements": await self._rows(Movement, animal.id, Movement.occurred_on),
        }
        title = f"Fiche animal — {animal.ear_tag}"
        return await self._generate(
            "animal_record.html",
            animal.farm_id,
            animal.id,
            DocumentType.REPORT,
            title,
            context,
            user,
        )

    async def health_book(self, animal_id: UUID, user: User) -> Document:
        animal = await self._animal(animal_id, user)
        context = {
            "animal": animal,
            "vaccinations": await self._rows(Vaccination, animal.id, Vaccination.administered_on),
            "dewormings": await self._rows(Deworming, animal.id, Deworming.administered_on),
            "screenings": await self._rows(Screening, animal.id, Screening.tested_on),
            "diagnoses": await self._rows(Diagnosis, animal.id, Diagnosis.diagnosed_at),
            "treatments": await self._rows(Treatment, animal.id, Treatment.start_date),
            "exams": await self._rows(ClinicalExam, animal.id, ClinicalExam.examined_at),
            "mastitis": await self._rows(MastitisRecord, animal.id, MastitisRecord.detected_on),
            "lameness": await self._rows(LamenessRecord, animal.id, LamenessRecord.observed_on),
        }
        title = f"Carnet sanitaire — {animal.ear_tag}"
        return await self._generate(
            "health_book.html",
            animal.farm_id,
            animal.id,
            DocumentType.HEALTH_BOOK,
            title,
            context,
            user,
        )

    async def prescription(self, animal_id: UUID, treatment_id: UUID, user: User) -> Document:
        animal = await self._animal(animal_id, user)
        treatment = await self.session.get(Treatment, treatment_id)
        if treatment is None or treatment.animal_id != animal.id:
            raise ResourceNotFound("Treatment not found")
        if not treatment.verified_by_vet or treatment.vet_id is None:
            raise SpatialRuleViolation("Only a treatment prescribed by a veterinarian is printed")
        context = {
            "animal": animal,
            "treatment": treatment,
            "days": (treatment.end_date - treatment.start_date).days + 1,
            "vet": await self._optional(User, treatment.vet_id),
            "diagnosis": await self._optional(Diagnosis, treatment.diagnosis_id),
        }
        title = f"Ordonnance — {animal.ear_tag}"
        return await self._generate(
            "prescription.html",
            animal.farm_id,
            animal.id,
            DocumentType.PRESCRIPTION,
            title,
            context,
            user,
            links={"treatment_id": treatment.id, "diagnosis_id": treatment.diagnosis_id},
        )

    async def withdrawals(self, farm_id: UUID, user: User, day: date | None = None) -> Document:
        await self._writer(farm_id, user)
        day = day or farm_today()
        items = [
            {
                **item.model_dump(),
                "milk_until": item.milk_free_on - timedelta(days=1),
                "meat_until": item.meat_free_on - timedelta(days=1),
            }
            for item in await self.vet.withdrawals(farm_id, day)
        ]
        title = f"Lait et viande à écarter — {day:%d/%m/%Y}"
        return await self._generate(
            "withdrawals.html",
            farm_id,
            None,
            DocumentType.OTHER,
            title,
            {"day": day, "items": items},
            user,
        )

    async def monthly_report(self, farm_id: UUID, month: str, user: User) -> Document:
        await self._writer(farm_id, user)
        first, following = _month_bounds(month)
        start, end = _moment(first), _moment(following)

        alerts = list(
            await self.session.scalars(
                select(Alert).where(
                    Alert.farm_id == farm_id, Alert.occurred_at >= start, Alert.occurred_at < end
                )
            )
        )
        by_type: dict[str, dict[str, Any]] = {}
        for alert in alerts:
            row = by_type.setdefault(
                alert.alert_type,
                {
                    "alert_type": alert.alert_type,
                    "warning": 0,
                    "critical": 0,
                    "confirmed": 0,
                    "rejected": 0,
                },
            )
            row["critical" if alert.severity == "CRITICAL" else "warning"] += 1
            if alert.vet_verdict == "CONFIRMED":
                row["confirmed"] += 1
            elif alert.vet_verdict == "REJECTED":
                row["rejected"] += 1
        judged = sum(row["confirmed"] + row["rejected"] for row in by_type.values())
        confirmed = sum(row["confirmed"] for row in by_type.values())

        diagnoses = (
            await self.session.execute(
                select(Diagnosis, Animal.ear_tag)
                .join(Animal, Animal.id == Diagnosis.animal_id)
                .where(
                    Diagnosis.farm_id == farm_id,
                    Diagnosis.diagnosed_at >= start,
                    Diagnosis.diagnosed_at < end,
                )
                .order_by(Diagnosis.diagnosed_at)
            )
        ).all()
        treatments = (
            await self.session.execute(
                select(Treatment, Animal.ear_tag)
                .join(Animal, Animal.id == Treatment.animal_id)
                .where(
                    Treatment.farm_id == farm_id,
                    Treatment.start_date >= first,
                    Treatment.start_date < following,
                )
                .order_by(Treatment.start_date)
            )
        ).all()
        events = list(
            await self.session.scalars(
                select(ReproductionEvent)
                .join(Animal, Animal.id == ReproductionEvent.animal_id)
                .where(
                    Animal.farm_id == farm_id,
                    ReproductionEvent.occurred_at >= start,
                    ReproductionEvent.occurred_at < end,
                )
            )
        )

        def count(*kinds: str, outcome: str | None = None) -> int:
            return sum(
                1
                for event in events
                if event.event_type in kinds and (outcome is None or event.outcome == outcome)
            )

        context = {
            "month_label": f"{MONTHS[first.month - 1]} {first.year}",
            "alerts_total": len(alerts),
            "alerts_by_type": sorted(by_type.values(), key=lambda row: row["alert_type"]),
            "accuracy": 100 * confirmed / judged if judged else None,
            "diagnoses": [{**_columns(row[0]), "ear_tag": row[1]} for row in diagnoses],
            "treatments": [{**_columns(row[0]), "ear_tag": row[1]} for row in treatments],
            "heats": count("HEAT"),
            "inseminations": count("INSEMINATION", "MATING"),
            "positive_checks": count("PREGNANCY_CHECK", outcome="POSITIVE") + count("PREGNANCY"),
            "calvings": count("CALVING", "BIRTH"),
        }
        title = f"Rapport sanitaire mensuel — {context['month_label']}"
        return await self._generate(
            "monthly_report.html", farm_id, None, DocumentType.REPORT, title, context, user
        )

    async def visit_report(self, farm_id: UUID, visit_id: UUID, user: User) -> Document:
        await self._writer(farm_id, user)
        visit = await self.session.get(VetVisit, visit_id)
        if visit is None or visit.farm_id != farm_id:
            raise ResourceNotFound("Visit not found")
        moment = visit.done_at or visit.planned_for
        day = moment.astimezone(ZoneInfo(FARM_TIMEZONE)).date()
        start, end = _moment(day), _moment(day + timedelta(days=1))
        rows = []
        for animal in sorted(visit.animals, key=lambda animal: animal.ear_tag):
            diagnoses = await self.session.scalars(
                select(Diagnosis).where(
                    Diagnosis.animal_id == animal.id,
                    Diagnosis.diagnosed_at >= start,
                    Diagnosis.diagnosed_at < end,
                )
            )
            treatments = await self.session.scalars(
                select(Treatment).where(
                    Treatment.animal_id == animal.id,
                    Treatment.start_date == day,
                    Treatment.verified_by_vet.is_(True),
                )
            )
            rows.append(
                {"animal": animal, "diagnoses": list(diagnoses), "treatments": list(treatments)}
            )
        context = {
            "visit": visit,
            "vet": await self._optional(User, visit.vet_id),
            "animals": rows,
        }
        title = f"Compte rendu de visite — {day:%d/%m/%Y}"
        return await self._generate(
            "visit_report.html",
            farm_id,
            None,
            DocumentType.REPORT,
            title,
            context,
            user,
            links={"visit_id": visit.id},
        )

    # --- helpers ------------------------------------------------------------------------

    async def _generate(
        self,
        template: str,
        farm_id: UUID,
        animal_id: UUID | None,
        doc_type: DocumentType,
        title: str,
        context: dict[str, Any],
        user: User,
        links: dict[str, UUID | None] | None = None,
    ) -> Document:
        farm = await self.session.get(Farm, farm_id)
        number = await self.documents.next_number(farm_id)
        pdf = render_pdf(
            template,
            {
                **context,
                "farm": farm,
                "title": title,
                "number": number,
                "generated_at": datetime.now(timezone.utc),
                "author": user,
            },
        )
        meta = DocumentMeta(
            doc_type=doc_type,
            title=title[:200],
            document_date=farm_today(),
            tags=["généré"],
            **(links or {}),
        )
        return await self.documents.add(
            farm_id, animal_id, meta, pdf, user, DocumentSource.GENERATED, number=number
        )

    async def _animal(self, animal_id: UUID, user: User) -> Animal:
        animal = await self.vet.get_animal(animal_id)
        await self._writer(animal.farm_id, user)
        return animal

    async def _writer(self, farm_id: UUID, user: User) -> None:
        """Generating a PDF adds a document: every member except read-only."""
        if await self.vet.member_role(farm_id, user) == READ_ONLY:
            raise PermissionDenied("Read-only members cannot generate documents")

    async def _optional(self, model, record_id: UUID | None):
        return None if record_id is None else await self.session.get(model, record_id)

    async def _rows(self, model, animal_id: UUID, order) -> list:
        statement = select(model).where(model.animal_id == animal_id).order_by(order.desc())
        return list(await self.session.scalars(statement))

    @staticmethod
    def _withdrawals_of(treatments: list[Treatment]) -> list[dict[str, Any]]:
        today = farm_today()
        return [
            {
                "product": treatment.product,
                "milk_withheld": treatment.milk_free_on > today,
                "meat_withheld": treatment.meat_free_on > today,
                "milk_until": treatment.milk_free_on - timedelta(days=1),
                "meat_until": treatment.meat_free_on - timedelta(days=1),
            }
            for treatment in treatments
            if treatment.start_date <= today
            and (treatment.milk_free_on > today or treatment.meat_free_on > today)
        ]


def _columns(record: Any) -> dict[str, Any]:
    return {column.key: getattr(record, column.key) for column in record.__table__.columns}

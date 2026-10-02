from app.database.base import Base
from app.models.animal import Animal, Esp32Device
from app.models.audit_log import AuditLog
from app.models.business import Alert, AnimalWeight, HealthRecord, MilkProduction, ReproductionEvent
from app.models.collar import CollarEvent, CollarReport
from app.models.document import Document, DocumentCounter
from app.models.farm import Farm, UserFarmPermission
from app.models.health_records import (
    ClinicalExam,
    Deworming,
    LamenessRecord,
    MastitisRecord,
    Screening,
    Vaccination,
)
from app.models.infrastructure import InfrastructureDevice, LoRaGateway
from app.models.invitation import FarmInvitation
from app.models.map_background import MapBackground
from app.models.notification import Notification, PushSubscription
from app.models.sector import Sector
from app.models.site import FarmSite
from app.models.sync import CloudSyncEvent, SyncOutbox
from app.models.task import FarmTask, task_animals
from app.models.telemetry import (
    AnimalLocationHistory,
    CurrentAnimalLocation,
    DeviceRouteHistory,
    GatewayReception,
    ProcessedIoTMessage,
    SensorMeasurement,
    ZoneEvent,
)
from app.models.user import Role, User, user_roles
from app.models.veterinary import (
    AnimalWatch,
    Diagnosis,
    HealthThreshold,
    Treatment,
    VetVisit,
    vet_visit_animals,
)
from app.models.zone import FarmZone

__all__ = [
    "CollarEvent",
    "CollarReport",
    "Notification",
    "PushSubscription",
    "FarmTask",
    "task_animals",
    "Document",
    "DocumentCounter",
    "Vaccination",
    "Screening",
    "MastitisRecord",
    "LamenessRecord",
    "Deworming",
    "ClinicalExam",
    "Alert",
    "Animal",
    "AnimalLocationHistory",
    "AnimalWatch",
    "AnimalWeight",
    "AuditLog",
    "Base",
    "CurrentAnimalLocation",
    "CloudSyncEvent",
    "DeviceRouteHistory",
    "Diagnosis",
    "Esp32Device",
    "Farm",
    "FarmInvitation",
    "FarmSite",
    "FarmZone",
    "MapBackground",
    "Sector",
    "GatewayReception",
    "HealthThreshold",
    "HealthRecord",
    "InfrastructureDevice",
    "LoRaGateway",
    "MilkProduction",
    "ProcessedIoTMessage",
    "ReproductionEvent",
    "Role",
    "SensorMeasurement",
    "SyncOutbox",
    "Treatment",
    "User",
    "VetVisit",
    "vet_visit_animals",
    "UserFarmPermission",
    "user_roles",
    "ZoneEvent",
]

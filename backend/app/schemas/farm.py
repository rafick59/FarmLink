from __future__ import annotations

import math
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


class PolygonGeometry(BaseModel):
    """A WGS 84 GeoJSON polygon, expressed as longitude/latitude pairs."""

    type: Literal["Polygon"]
    coordinates: list[list[tuple[float, float]]]

    @model_validator(mode="after")
    def validate_polygon(self) -> PolygonGeometry:
        if not self.coordinates:
            raise ValueError("A polygon needs at least one linear ring")
        for ring in self.coordinates:
            if len(ring) < 4:
                raise ValueError("Each polygon ring needs at least four positions")
            if ring[0] != ring[-1]:
                raise ValueError("Each polygon ring must be closed")
            for longitude, latitude in ring:
                if not math.isfinite(longitude) or not math.isfinite(latitude):
                    raise ValueError("Polygon coordinates must be finite numbers")
                if not -180 <= longitude <= 180 or not -90 <= latitude <= 90:
                    raise ValueError("Polygon coordinates are outside WGS 84 bounds")
        return self


class FarmZoneFields(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    zone_type: Literal[
        "PASTURE",
        "BARN",
        "GRAZING_AREA",
        "MILKING_AREA",
        "FEEDING_AREA",
        "QUARANTINE",
        "VETERINARY_AREA",
        "RESTRICTED",
        "OTHER",
    ] = "OTHER"
    is_restricted: bool = False
    entry_alert_enabled: bool = True
    exit_alert_enabled: bool = True
    description: str | None = Field(default=None, max_length=2000)
    boundary: PolygonGeometry


class FarmInitialZoneCreate(FarmZoneFields):
    """A zone supplied with a new farm; its code comes from the service."""


class FarmInitialLoRaGatewayCreate(BaseModel):
    """A physical gateway registered with the identity printed on the device."""

    name: str = Field(min_length=1, max_length=160)
    hardware_id: str = Field(
        min_length=8,
        max_length=80,
        description="Unique gateway EUI or hardware identifier printed on the device",
    )
    network_address: str = Field(
        min_length=1,
        max_length=80,
        description="MQTT client name used by the gateway on the farm network",
    )
    frequency_band: Literal["EU868", "US915", "AS923", "OTHER"]
    communication_protocol: Literal["MQTT"] = "MQTT"
    firmware_version: str = Field(min_length=1, max_length=80)
    ip_address: str | None = Field(default=None, max_length=64)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)

    @field_validator("hardware_id")
    @classmethod
    def normalize_hardware_id(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("name", "network_address", "firmware_version", "ip_address")
    @classmethod
    def strip_gateway_text(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class FarmCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    address: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=120)
    region: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=40)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    status: Literal["active", "inactive", "archived"] = "active"
    boundary: PolygonGeometry
    zones: list[FarmInitialZoneCreate] = Field(min_length=1)
    # Optional for the prototype (the collars reach the PC over WiFi); kept for the Pi.
    lora_gateways: list[FarmInitialLoRaGatewayCreate] = Field(default_factory=list)


class FarmUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    owner_name: str | None = Field(default=None, max_length=160)
    address: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=120)
    region: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=40)
    status: Literal["active", "inactive", "archived"] | None = None


class LoRaGatewayRead(BaseModel):
    id: UUID
    zone_id: UUID | None = None
    name: str
    hardware_id: str
    network_address: str | None = None
    ip_address: str | None = None
    frequency_band: str
    communication_protocol: str | None = None
    firmware_version: str | None = None
    status: str
    latitude: float | None = None
    longitude: float | None = None
    last_seen_at: datetime | None = None
    is_active: bool = True


class FarmRead(BaseModel):
    id: UUID
    name: str
    code: str
    owner_name: str | None = None
    address: str | None = None
    city: str | None = None
    region: str | None = None
    country: str | None = None
    postal_code: str | None = None
    status: str
    boundary: PolygonGeometry
    lora_gateway_count: int
    zone_count: int
    area_hectares: float | None = None


class FarmTopologyRead(FarmRead):
    lora_gateways: list[LoRaGatewayRead]
    capabilities: FarmCapabilitiesRead


class FarmZoneCreate(FarmZoneFields):
    """Codes are generated server-side for zones added after a farm exists."""

    sector_id: UUID | None = None  # one sector of this farm, or none


class FarmZoneUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    zone_type: (
        Literal[
            "PASTURE",
            "BARN",
            "GRAZING_AREA",
            "MILKING_AREA",
            "FEEDING_AREA",
            "QUARANTINE",
            "VETERINARY_AREA",
            "RESTRICTED",
            "OTHER",
        ]
        | None
    ) = None
    is_restricted: bool | None = None
    entry_alert_enabled: bool | None = None
    exit_alert_enabled: bool | None = None
    description: str | None = Field(default=None, max_length=2000)
    boundary: PolygonGeometry | None = None
    sector_id: UUID | None = None  # sent as null: the zone leaves its sector


class FarmZoneRead(BaseModel):
    id: UUID
    farm_id: UUID
    name: str
    code: str | None = None
    zone_type: str = "OTHER"
    is_restricted: bool = False
    entry_alert_enabled: bool = True
    exit_alert_enabled: bool = True
    description: str | None = None
    boundary: PolygonGeometry
    sector_id: UUID | None = None


class FarmMemberAssign(BaseModel):
    user_id: UUID
    role_name: Literal["FARM_OWNER", "FARM_MANAGER", "VETERINARIAN", "FARM_WORKER", "READ_ONLY"]


class FarmEmployeeCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    password: str = Field(min_length=8, max_length=128)
    # The owner creates every role but owner; an administrator also names owners.
    role_name: Literal["FARM_OWNER", "FARM_MANAGER", "VETERINARIAN", "FARM_WORKER", "READ_ONLY"] = (
        "FARM_WORKER"
    )


class FarmMemberUpdate(BaseModel):
    email: EmailStr | None = None
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    role_name: (
        Literal["FARM_OWNER", "FARM_MANAGER", "VETERINARIAN", "FARM_WORKER", "READ_ONLY"] | None
    ) = None


class FarmMemberPasswordUpdate(BaseModel):
    password: str = Field(min_length=8, max_length=128)


class FarmMemberRead(BaseModel):
    user_id: UUID
    full_name: str
    email: EmailStr
    phone: str | None = None
    role_name: str
    active: bool = True
    can_manage_farm: bool
    can_manage_users: bool
    can_manage_infrastructure: bool
    can_create_zones: bool
    can_manage_animals: bool
    can_record_animal_data: bool
    can_manage_health: bool


class FarmCapabilitiesRead(BaseModel):
    can_manage_users: bool
    can_manage_infrastructure: bool
    can_manage_animals: bool
    can_record_animal_data: bool
    can_manage_health: bool
    # Farm owner or system administrator: name, address… of this farm.
    can_edit_details: bool = False
    # System administrator only: archive / restore.
    can_archive: bool = False
    # Draw, change and delete the farm's map zones (owner, manager, administrator).
    can_manage_zones: bool = False


class FarmFeatureCollectionRead(BaseModel):
    type: Literal["FeatureCollection"] = "FeatureCollection"
    features: list[dict[str, Any]]


class FarmMemberStatus(BaseModel):
    active: bool


class InternalZone(BaseModel):
    """What another farm service (cameras) needs to know about a map zone."""

    model_config = {"from_attributes": True}

    id: UUID
    farm_id: UUID
    name: str
    zone_type: str
    sector_id: UUID | None = None


class FarmLayoutZone(FarmZoneFields):
    """A zone in the full edit of a farm: with its id when it already exists, without for a
    new one. A zone of the farm missing from the list is deleted."""

    sector_id: UUID | None = None

    id: UUID | None = None


class FarmLayoutGateway(FarmInitialLoRaGatewayCreate):
    """A LoRa gateway in the full edit of a farm (id: existing; none: new; missing: deleted)."""

    id: UUID | None = None
    is_active: bool = True
    # An existing gateway may have no position yet; a new one is placed on the map.
    latitude: float | None = Field(default=None, ge=-90, le=90)  # type: ignore[assignment]
    longitude: float | None = Field(default=None, ge=-180, le=180)  # type: ignore[assignment]

    @model_validator(mode="after")
    def new_ones_are_placed(self) -> FarmLayoutGateway:
        if self.id is None and (self.latitude is None or self.longitude is None):
            raise ValueError("A new gateway needs its position on the map")
        return self


class FarmLayoutUpdate(BaseModel):
    """Everything about a farm at once (platform administrator): saved together or not at all."""

    name: str = Field(min_length=1, max_length=160)
    owner_name: str | None = Field(default=None, max_length=160)
    address: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=120)
    region: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=40)
    boundary: PolygonGeometry
    zones: list[FarmLayoutZone] = Field(min_length=1)
    lora_gateways: list[FarmLayoutGateway] = Field(default_factory=list)

    @model_validator(mode="after")
    def distinct(self) -> FarmLayoutUpdate:
        names = [zone.name.strip().lower() for zone in self.zones]
        if len(names) != len(set(names)):
            raise ValueError("Two zones of the farm have the same name")
        hardware = [gateway.hardware_id for gateway in self.lora_gateways]
        if len(hardware) != len(set(hardware)):
            raise ValueError("Two gateways have the same printed identifier")
        ids = [zone.id for zone in self.zones if zone.id is not None] + [
            gateway.id for gateway in self.lora_gateways if gateway.id is not None
        ]
        if len(ids) != len(set(ids)):
            raise ValueError("A zone or a gateway is sent twice")
        return self

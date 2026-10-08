from fastapi import APIRouter

from app.api.routes import (
    animals,
    auth,
    business,
    calendar,
    collars,
    documents,
    farms,
    health_records,
    healthcheck,
    infrastructure,
    invitations,
    map_backgrounds,
    maps,
    me,
    notifications,
    operations,
    pdf,
    production,
    search,
    sectors,
    site,
    sync,
    tasks,
    telemetry,
    users,
    veterinary,
    zones,
)

api_router = APIRouter()
api_router.include_router(healthcheck.router, tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(me.router, tags=["me"])
api_router.include_router(farms.router, prefix="/farms", tags=["farms"])
api_router.include_router(invitations.router, tags=["invitations"])
api_router.include_router(zones.router, prefix="/zones", tags=["zones"])
api_router.include_router(animals.router, prefix="/animals", tags=["animals"])
api_router.include_router(animals.device_router, prefix="/esp32-devices", tags=["esp32-devices"])
api_router.include_router(infrastructure.lora_router, prefix="/lora-nodes", tags=["lora-nodes"])
api_router.include_router(business.router, tags=["business"])
api_router.include_router(veterinary.router, tags=["veterinary"])
api_router.include_router(health_records.router, tags=["health-records"])
api_router.include_router(production.router, tags=["production"])
api_router.include_router(documents.router, tags=["documents"])
api_router.include_router(pdf.router, tags=["pdf"])
api_router.include_router(calendar.router, tags=["calendar"])
api_router.include_router(tasks.router, tags=["tasks"])
api_router.include_router(notifications.router, tags=["notifications"])
api_router.include_router(sectors.router, tags=["sectors"])
api_router.include_router(collars.router, tags=["collars"])
api_router.include_router(search.router, tags=["search"])
api_router.include_router(telemetry.router, prefix="/iot", tags=["iot"])
api_router.include_router(maps.router, prefix="/maps", tags=["maps"])
api_router.include_router(map_backgrounds.router, tags=["map-background"])
api_router.include_router(users.router, prefix="/users", tags=["users"])
api_router.include_router(operations.router, prefix="/operations", tags=["operations"])
api_router.include_router(site.router, prefix="/site", tags=["site"])
api_router.include_router(sync.router, prefix="/sync", tags=["sync"])

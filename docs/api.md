# API

The Phase 1 API is mounted under `/api/v1`.

```text
GET  /health
POST /auth/login
GET  /auth/me
GET  /users
POST /users
GET  /farms
POST /farms
GET  /farms/geojson
GET  /farms/{farm_id}
GET  /farms/{farm_id}/zones
POST /farms/{farm_id}/zones
GET  /farms/{farm_id}/members
PUT  /farms/{farm_id}/members
POST /farms/{farm_id}/employees
```

Protected routes use JWT bearer authentication. Administrative user management
and farm/zone creation require the `SYSTEM_ADMIN` role.

`POST /farms` accepts a WGS 84 GeoJSON `Polygon` plus at least one LoRa gateway.
Each gateway includes its printed hardware ID/EUI, MQTT client name, radio band,
firmware, and map position so the farm server can validate incoming messages.
`POST /farms/{farm_id}/zones` accepts a GeoJSON polygon and succeeds only when
the complete zone is inside the farm boundary. `GET /farms/geojson` returns the
same authenticated farm geometry as a GeoJSON `FeatureCollection`, suitable for
a mapping connector.

Farm reads and infrastructure reads are automatically limited to the caller's
farm assignments. `SYSTEM_ADMIN` users see every farm and can assign an existing
user to any farm role through `PUT /farms/{farm_id}/members`. Accepted farm
roles are `FARM_OWNER`, `FARM_MANAGER`, `FARM_WORKER`, `VETERINARIAN`, and
`READ_ONLY`. Farm owners and managers may create an employee for their assigned
farm through `POST /farms/{farm_id}/employees`; employees cannot add users.

`POST /animals` creates the animal and its required active ESP32 in one
transaction. The ESP32 identifier is the value transmitted by the device and
must be globally unique.

Gateways publish locally to:

```text
farmpulse/{farm_uuid}/gateways/{gateway_id}/devices/{esp32_id}/{message_type}
```

where `message_type` is `telemetry`, `location`, or `status`. The backend rejects
unknown IDs and any cross-farm gateway/device combination.

`GET /sync/status` is administrator-only. A cloud hub receives signed batches
through `POST /sync/events`; this endpoint is authenticated with the backend-only
farm synchronization token and is never exposed to gateway or browser code.

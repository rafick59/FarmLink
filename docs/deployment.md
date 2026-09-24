# Deployment Foundation

The farm-server topology uses:

- PostGIS
- Redis
- Mosquitto MQTT
- FastAPI backend
- Vite frontend
- Nginx reverse proxy

PostgreSQL/PostGIS, Redis, MQTT, the API, and the web interface all run on the
farm server. Browsers and gateways on the farm LAN connect to the server's IP
address; normal farm work never depends on an internet connection.

Start with:

```bash
docker compose up --build
```

The Nginx service routes `/api/` and `/ws/` traffic to the backend and all other
traffic to the frontend.

## Offline-first synchronization

Every farm, gateway, animal/ESP32, and telemetry change is written to the local
PostGIS database first. The same transaction records a durable `sync_outbox`
event. When `CLOUD_SYNC_API_URL` is reachable, the background worker sends
pending events to the cloud hub and marks them as synchronized. Failed delivery
never blocks local work and is retried automatically.

The cloud deployment uses `DEPLOYMENT_ROLE=cloud`, the same
`CLOUD_SYNC_TOKEN`, and its cloud PostgreSQL URL as `DATABASE_URL`. Accepted
events are deduplicated in `cloud_sync_events` and projected into the cloud farm,
gateway, animal, ESP32, and telemetry tables. Only `SYSTEM_ADMIN` accounts can
read all farms; every other account remains limited by `user_farms`.

Map drawing still works without internet. If satellite tiles are unavailable,
FarmPulse substitutes a local offline map background; previously configured
farm boundaries, zones, gateway positions, and animal locations remain usable.

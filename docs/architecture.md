# FarmPulse Architecture

Phase 1 establishes a modular foundation:

```text
React internal app
  -> REST API
  -> FastAPI routes
  -> business services
  -> repositories
  -> SQLAlchemy async
  -> PostgreSQL/PostGIS
```

Redis is used for cache and deduplication foundations. MQTT is represented by a
connection wrapper and topic registry so later phases can add message consumers
without leaking broker credentials to the frontend.

Routes stay thin. Business rules live in services. Database access lives in
repositories.

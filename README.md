# FarmPulse

FarmPulse is an internal smart-farming application for connected livestock operations.
It starts at a private login screen and exposes role-based internal tools for farm,
animal, IoT infrastructure, telemetry, and alert workflows.

This repository currently implements Phase 1: the foundation.

## Phase 1 Included

- FastAPI application shell
- SQLAlchemy 2.x async database foundation
- PostgreSQL/PostGIS Alembic migration
- Redis connection helper
- MQTT client wrapper and topic registry
- JWT authentication utilities
- Users, roles, and farm permission models
- Auth and user API routes
- Docker Compose services for PostGIS, Redis, Mosquitto, backend, frontend, and Nginx
- React + TypeScript + Vite + Material UI login/dashboard shell

## Local Development

Copy `.env.example` to `.env`, then adjust secrets before running production-like
services.

```bash
docker compose up --build
```

Backend source lives in `backend/`.
Frontend source lives in `frontend/`.

## Local development sign-in

When the Docker development stack starts for the first time, it creates a local-only
administrator account:

- Email: `admin@farmpulse.dev`
- Password: `FarmPulse123!`

Change `DEVELOPMENT_ADMIN_EMAIL` and `DEVELOPMENT_ADMIN_PASSWORD` in `.env` before
using any shared environment. The account is not created outside development mode.

## Default API Surface

- `GET /api/v1/health`
- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`
- `GET /api/v1/users`
- `POST /api/v1/users`

## Validation Targets

Backend:

```bash
cd backend
python -m pytest
python -m ruff check .
python -m mypy app
python -m compileall app
alembic upgrade head
```

Frontend:

```bash
cd frontend
npm run lint
npm run test
npm run build
```

Docker:

```bash
docker compose config
```

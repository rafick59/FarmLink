# Security Foundation

- JWT access and refresh token helpers are centralized in `app/core/security.py`.
- Password hashing uses Passlib with bcrypt.
- Route authorization is enforced with FastAPI dependencies.
- Global roles and farm permissions are separate.
- MQTT, Redis, and PostgreSQL settings are backend-only environment values.
- `.env` is ignored by Git.

Production deployments must replace every `change-me` value.

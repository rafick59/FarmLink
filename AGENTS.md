# FarmPulse Agent Notes

- Build only the requested phase. Phase 1 is the foundation for auth, users, roles,
  farm permissions, infrastructure connections, and project tooling.
- Keep business rules in services, not FastAPI routes.
- Keep database queries in repositories/selectors, not routes or visual components.
- Do not expose PostgreSQL, Redis, MQTT, or internal secrets to the frontend.
- Do not hard-code frontend colors inside business components; use the central theme.
- The project is local-first and Docker-ready.

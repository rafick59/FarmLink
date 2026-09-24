# Backend Agent Notes

- Keep FastAPI routes focused on HTTP input/output.
- Put business decisions in `app/services`.
- Put SQLAlchemy queries in `app/repositories`.
- Use async SQLAlchemy sessions throughout application code.
- Add or update Alembic migrations whenever database models change.
- Never expose backend-only settings, broker credentials, or database URLs to
  frontend code.

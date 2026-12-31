# Kyudo API and worker image. Build context: kyudo/ (so the fixtures are included).
FROM python:3.12-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.13.13 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1
WORKDIR /srv/kyudo/apps/api

COPY apps/api/pyproject.toml apps/api/uv.lock apps/api/README.md ./
RUN uv sync --frozen --no-dev --no-install-project

COPY apps/api/kyudo_api ./kyudo_api
COPY apps/api/alembic.ini ./alembic.ini
COPY apps/api/scripts ./scripts
COPY data /srv/kyudo/data
RUN uv sync --frozen --no-dev && useradd --system --uid 10001 kyudo
# Last, so a new commit does not invalidate the cached layers above. /api/health reports it.
ARG KYUDO_COMMIT=local
ENV KYUDO_COMMIT=$KYUDO_COMMIT
USER kyudo
EXPOSE 8000
CMD ["uvicorn", "kyudo_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]

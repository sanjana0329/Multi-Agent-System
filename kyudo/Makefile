# Kyudo – run from kyudo/. `make help` lists everything.
SHELL := /bin/bash
API := apps/api
WEB := apps/web
API_PORT ?= 8000
COMPOSE := docker compose --env-file .env -f infra/docker-compose.yml -f infra/compose.override.yml --profile local

.DEFAULT_GOAL := help
.PHONY: help setup check test lint format typecheck dev down logs api web e2e eval integration

help: ## Show the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-12s %s\n", $$1, $$2}'

setup: ## Install everything and create kyudo/.env (first time)
	cd $(API) && uv sync
	cd $(WEB) && npm ci
	python3 infra/scripts/init_env.py

check: lint typecheck test ## Lint, type-check and test API and web (what CI runs)

lint: ## Ruff + ESLint + format checks (what CI runs)
	cd $(API) && uv run ruff check . && uv run ruff format --check .
	cd $(WEB) && npm run lint && npm run format:check

format: ## Fix formatting and safe lint findings in API and web
	cd $(API) && uv run ruff format . && uv run ruff check --fix .
	cd $(WEB) && npm run format && npm run lint:fix

typecheck: ## mypy + tsc
	cd $(API) && uv run mypy kyudo_api tests scripts
	cd $(WEB) && npm run typecheck

test: ## Unit tests (no Docker, no network, no keys)
	cd $(API) && uv run pytest -q
	cd $(WEB) && npm run test

dev: ## Whole stack in Docker with hot reload: http://localhost:8080
	$(COMPOSE) up --build

down: ## Stop the Docker stack (data stays)
	$(COMPOSE) down

logs: ## Follow the Docker logs
	$(COMPOSE) logs -f --tail=100

api: ## API only, outside Docker (needs the stores from `make dev`)
	cd $(API) && uv run uvicorn kyudo_api.main:app --reload --port $(API_PORT)

web: ## Web only, with mock data (no backend needed)
	cd $(WEB) && NEXT_PUBLIC_DEMO_MOCKS=1 npm run dev

integration: ## Database, Redis and Fuseki tests against the running stack
	set -a && source .env && set +a && cd $(API) && KYUDO_INTEGRATION=1 \
	  DATABASE_URL=postgresql+asyncpg://$${POSTGRES_USER:-kyudo}:$${POSTGRES_PASSWORD}@localhost:$${KYUDO_PG_PORT:-55432}/$${POSTGRES_DB:-kyudo} \
	  REDIS_URL=redis://localhost:$${KYUDO_REDIS_PORT:-56379}/0 FUSEKI_URL=http://localhost:$${KYUDO_FUSEKI_PORT:-53030} \
	  uv run pytest -q -m integration

e2e: ## Playwright end-to-end tests; settings from the E2E_ lines of .env (default http://localhost:3000)
	cd $(WEB) && npx playwright install --with-deps chromium && npm run test:e2e

invite: ## Invite a person to the demo group: make invite EMAIL=... NAME="..." (prints a password once)
	$(COMPOSE) exec api python -m kyudo_api.invite "$(EMAIL)" "$(NAME)"

eval: ## Score the golden scenarios (Phase 3)
	@test -f $(API)/kyudo_api/evals/run.py && (cd $(API) && uv run python -m kyudo_api.evals.run) \
	  || echo "make eval arrives in Phase 3 (golden scenarios + scorer)."

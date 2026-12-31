# Kyudo, the research agent

**Agentic Research Assistant: AI Agents for the Daily Life of a Research Group**

Planspiel WS 2026/27 | TU Chemnitz | Group 1 | 9Bow Tech

🔗 **Live demo:** [kyudo-9bowtech.de](https://kyudo-9bowtech.de) &nbsp;·&nbsp; 🎤 **Pitch deck:** [kyudo-pitches.vercel.app/pitch-2](https://kyudo-pitches.vercel.app/pitch-2/)

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1C3C3C?logo=langchain&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Apache Jena](https://img.shields.io/badge/Apache%20Jena-Fuseki-D22128?logo=apache&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

---

## Table of contents

1. [About the project](#about-the-project)
2. [Who it is for](#who-it-is-for)
3. [Key features](#key-features)
4. [The agents](#the-agents)
5. [System architecture](#system-architecture)
6. [Agent workflow (LangGraph)](#agent-workflow-langgraph)
7. [How a run works, step by step](#how-a-run-works-step-by-step)
8. [Database design](#database-design)
9. [Knowledge graph](#knowledge-graph)
10. [LLM routing and privacy](#llm-routing-and-privacy)
11. [API reference](#api-reference)
12. [Web app pages](#web-app-pages)
13. [Tech stack](#tech-stack)
14. [Repository structure](#repository-structure)
15. [Getting started](#getting-started)
16. [Configuration](#configuration)
17. [Testing and quality](#testing-and-quality)
18. [CI/CD and deployment](#cicd-and-deployment)
19. [Security and privacy principles](#security-and-privacy-principles)
20. [Roadmap](#roadmap)
21. [Team](#team-9bow-tech)

---

## About the project

A research group works across many tools at once: GitLab for code, email for coordination, separate places for papers, meeting notes, deadlines and teaching material. Keeping track of all of it takes time away from the research itself.

**Kyudo** is a team of AI agents that takes over this coordination work. You describe a goal (for example *"Prepare Thursday's group meeting"*), and the agents plan the steps, collect the relevant information from the group's tools and return a draft you can check and approve. All agents share one group **knowledge graph**, so what one agent learns is available to the others, and every fact keeps a link to its source.

> **No source, no statement.** Before anything reaches the user, the Evidence Checker removes every line it cannot trace back to a real source.

## Who it is for

| Group | Typical needs |
|---|---|
| **Professors** | Overview of the quality and progress of department projects |
| **PhD researchers** | Papers, experiments and conference deadlines |
| **Student assistants** | Literature surveys, project tasks and course material |

The first pilot runs with the VSR group at TU Chemnitz.

## Key features

- 🎯 **Goal in, plan out:** one sentence becomes a plan of jobs for the right agents.
- ⚡ **Agents work in parallel:** research, project, teaching and student agents collect facts at the same time.
- 🔎 **Sourced answers:** every agenda line and email shows *why* it is there, where it came from and how confident Kyudo is.
- ✅ **Human approval:** the run pauses until a person approves, edits or rejects each item. Nothing is sent before that.
- 📡 **Live progress:** the browser follows every agent step in real time over Server-Sent Events.
- 🧠 **Group memory:** facts are stored in an RDF knowledge graph (PROV-O) and can be explored in 2D/3D.
- 🛡️ **Privacy by design:** names, emails and matriculation numbers are pseudonymised before any LLM sees them.
- 📊 **Behind the scenes:** every LLM call is logged (endpoint, model, latency, masked preview) and shown per run.
- 📱 **QR audience intake:** the audience at a pitch can submit items through a QR code, with strict validation and limits.

## The agents

| # | Agent | Role | Status |
|---|---|---|---|
| 01 | Coordinator | Turns a goal into a plan and delegates the work to the other agents | ✅ in the graph |
| 02 | Student Agent | Tracks student theses, abstracts and their deadlines | ✅ in the graph |
| 03 | Project Agent | Follows project progress, open issues and merge requests in GitLab | ✅ in the graph |
| 04 | Research Agent | Finds and summarises relevant papers (arXiv, DBLP) | ✅ in the graph |
| 05 | Teaching Agent | Finds course deadlines such as exercise sheets | ✅ in the graph |
| 06 | Meeting Agent | Reads the last minutes and writes the agenda | ✅ in the graph |
| 07 | Communication Agent | Drafts emails and follow-ups for the people who need to act | ✅ in the graph |
| 08 | Paper Journey | Guides a paper from topic to submission: venues, deadlines, 8-week writing plan | 🚧 Phase 3 |
| 09 | Evidence Checker | Checks every statement against its source before anything reaches the user | ✅ in the graph |

In addition, an **Issues** step drafts GitLab issues, and the **Approval / Send** steps wait for the human decision and then carry out only what was approved.

---

## System architecture

```mermaid
flowchart LR
    user(["👤 User<br/>(browser)"])

    subgraph edge["Edge"]
        caddy["Caddy<br/>HTTPS · reverse proxy<br/>SSE without buffering"]
    end

    subgraph app["Kyudo stack (Docker Compose)"]
        web["Web<br/>Next.js 16 · React 19<br/>:3000"]
        api["API<br/>FastAPI · Uvicorn<br/>:8000"]
        worker["Worker<br/>arq + LangGraph<br/>agent graph"]
        migrate["migrate<br/>Alembic · checkpoint tables · seed<br/>(runs once)"]
    end

    subgraph stores["Data stores (internal network only)"]
        pg[("PostgreSQL 16<br/>+ pgvector<br/>app data · LangGraph checkpoints")]
        redis[("Redis 7<br/>job queue · run events pub/sub<br/>LLM rate limits")]
        fuseki[("Apache Jena Fuseki<br/>TDB2 knowledge graph<br/>one named graph per run")]
    end

    subgraph llm["LLM endpoints (OpenAI-compatible)"]
        saia["SAIA<br/>GWDG Academic Cloud"]
        vsr["VSR server<br/>(time window)"]
        ollama["Ollama<br/>(local, optional)"]
    end

    subgraph sources["Group data sources (read-only)"]
        gitlab["GitLab<br/>issues · MRs"]
        arxiv["arXiv"]
        dblp["DBLP"]
        ical["Calendars (iCal)"]
        files["Minutes · theses · course files"]
    end

    smtp["SMTP<br/>(approved emails only)"]
    gitlabw["GitLab demo project<br/>(approved issues only)"]

    user -->|HTTPS| caddy
    caddy -->|"/*"| web
    caddy -->|"/api/*"| api
    caddy -.->|"/api/runs/:id/events (SSE)"| api

    api --> pg
    api -->|enqueue run · read events| redis
    api --> fuseki
    worker -->|jobs · publish events| redis
    worker --> pg
    worker --> fuseki
    worker -->|LLM router| saia
    worker --> vsr
    worker --> ollama
    worker --> gitlab
    worker --> arxiv
    worker --> dblp
    worker --> ical
    worker --> files
    worker --> smtp
    worker --> gitlabw
    migrate --> pg
```

**How the pieces fit together**

| Component | Responsibility |
|---|---|
| **Caddy** | Single entry point. Routes `/api/*` to the API and everything else to the web app. The run-events stream is proxied with `flush_interval -1` so live events are not buffered. On the server it also terminates HTTPS (Let's Encrypt) for prod and staging. |
| **Web (Next.js)** | The user interface: goal composer, live run view, inbox for approvals, memory graph, run history. Can run fully on mock data (`NEXT_PUBLIC_DEMO_MOCKS=1`). |
| **API (FastAPI)** | Authentication (session cookies), creating runs, reading drafts, provenance and graphs, recording decisions, streaming events (SSE). |
| **Worker (arq)** | Runs the LangGraph agent graph outside the web process. Picks run jobs from Redis, publishes progress events, writes facts to the knowledge graph and checkpoints to Postgres. |
| **PostgreSQL + pgvector** | Users, groups, runs, events, drafts, approvals, audit log, LLM usage; also LangGraph checkpoints so a paused run survives restarts. |
| **Redis** | Job queue (arq), per-run pub/sub channels for live events, shared request budgets for the LLM endpoints, cache. |
| **Fuseki** | RDF knowledge graph (PROV-O + `ky:` vocabulary), validated with SHACL shapes. Never exposed through Caddy. |

### Deployment architecture

```mermaid
flowchart TB
    dev(["👩‍💻 Developer"]) -->|push / merge| gl["GitLab (TU Chemnitz)<br/>CI: lint · typecheck · test · build"]

    subgraph ec2["AWS EC2 · Ubuntu 24.04"]
        timer["systemd timer<br/>kyudo-autodeploy<br/>(every minute)"]
        edge["Edge Caddy (host)<br/>HTTPS · HSTS · security headers"]
        subgraph prod["Stack: kyudo-prod (branch main)"]
            pweb["web :3000"]
            papi["api :8000"]
            pdb[("postgres · redis · fuseki")]
        end
        subgraph stg["Stack: kyudo-staging (branch dev)"]
            sweb["web :3100"]
            sapi["api :8100"]
            sdb[("postgres · redis · fuseki")]
        end
        backup["Nightly backup<br/>pg_dump + N-Quads · 7 days"]
    end

    timer -->|git fetch · new commit?| gl
    timer -->|deploy.sh| prod
    timer -->|deploy.sh| stg
    gl -.->|"waits for /api/health = commit"| edge
    internet(["🌐 Users"]) --> edge
    edge -->|kyudo-9bowtech.de| pweb
    edge -->|kyudo-9bowtech.de/api| papi
    edge -->|"staging.… (basic auth, noindex)"| sweb
    edge --> sapi
    backup --> pdb
    backup --> sdb
```

The TU GitLab runners may not open SSH connections to the internet, so the server **pulls** its own deploys: a systemd timer checks GitLab every minute and deploys new commits (`dev` → staging, `main` → production). The CI deploy job only waits until `/api/health` reports the pipeline's commit.

---

## Agent workflow (LangGraph)

The graph is defined in [`kyudo/apps/api/kyudo_api/graph/build.py`](kyudo/apps/api/kyudo_api/graph/build.py). The diagram below is generated from the code (`uv run python -m kyudo_api.graph.build` → [`kyudo/docs/adr/graph.md`](kyudo/docs/adr/graph.md)).

```mermaid
flowchart TD
    start([Start]) --> coordinator["🧭 Coordinator<br/>goal → plan (LLM)"]
    coordinator -.->|fan-out| research["📚 Research<br/>arXiv · DBLP"]
    coordinator -.->|fan-out| project["🛠️ Project<br/>GitLab issues · MRs"]
    coordinator -.->|fan-out| teaching["🎓 Teaching<br/>course deadlines"]
    coordinator -.->|fan-out| student["🧑‍🎓 Student<br/>thesis milestones"]
    coordinator -.->|no collectors needed| meeting
    research --> meeting["🗓️ Meeting<br/>minutes → agenda"]
    project --> meeting
    teaching --> meeting
    student --> meeting
    meeting --> communication["✉️ Communication<br/>email drafts"]
    communication --> issues["🐞 Issues<br/>GitLab issue drafts"]
    issues --> evidence["🔍 Evidence Checker<br/>no source, no statement"]
    evidence --> approval{{"✋ Approval<br/>interrupt() — waits for a person"}}
    approval --> send["📤 Send<br/>only approved items"]
    send --> finish([End])
```

- The **Coordinator** makes one LLM call and returns a structured plan. If the LLM gives no usable plan twice, the standard meeting plan runs, so a run never stops at the start.
- Collecting agents run **in parallel** using LangGraph's `Send` (map-reduce). Findings are merged by id, so nothing is doubled.
- **Approval** pauses the graph with `interrupt()`. State is checkpointed in Postgres, so the run can wait for hours and survive restarts. The API resumes it with the user's decisions.
- **Send** is idempotent: on a retry it skips what was already sent.

## How a run works, step by step

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as Web (Next.js)
    participant A as API (FastAPI)
    participant R as Redis
    participant K as Worker (LangGraph)
    participant L as LLM router
    participant DB as PostgreSQL
    participant KG as Fuseki

    U->>W: Type a goal
    W->>A: POST /api/runs
    A->>DB: insert run (queued)
    A->>R: enqueue job
    A-->>W: 201 run id
    W->>A: GET /api/runs/{id}/events (SSE)
    R->>K: job
    K->>L: Coordinator: plan the goal (masked)
    L-->>K: plan
    par Collecting agents
        K->>K: research / project / teaching / student
    end
    K->>KG: store findings with provenance
    K->>R: publish events
    R-->>A: events
    A-->>W: live progress
    K->>K: meeting → communication → issues → evidence
    K->>DB: save draft + checkpoint (awaiting_approval)
    U->>W: Approve / edit / reject each item
    W->>A: POST /api/runs/{id}/decisions
    A->>DB: approvals + audit log
    A->>K: resume graph with decisions
    K->>K: send approved emails / GitLab issues
    K->>DB: run done
```

**Run states:** `queued` → `running` → `awaiting_approval` → `done` (or `failed`).
**Agent states:** `waiting` → `working` → `done` (or `error`).

---

## Database design

PostgreSQL 16 with the `pgvector` extension, managed with SQLAlchemy 2 (async) and Alembic migrations ([`db/models.py`](kyudo/apps/api/kyudo_api/db/models.py), [`db/migrations/`](kyudo/apps/api/kyudo_api/db/migrations/versions)).

**Rules:** all timestamps are timezone-aware UTC; connector tokens are stored only encrypted (Fernet); usage and audit tables never hold prompt text or personal data beyond ids.

### Entity-relationship diagram

```mermaid
erDiagram
    users ||--o{ memberships : "has"
    groups ||--o{ memberships : "has"
    groups ||--o{ connections : "owns"
    groups ||--o{ runs : "owns"
    groups ||--o{ chunks : "owns"
    users |o--o{ runs : "created_by"
    runs ||--o{ run_events : "emits"
    runs ||--o| drafts : "produces"
    runs ||--o{ approvals : "receives"
    users |o--o{ approvals : "decides"
    users |o--o{ audit_log : "actor"
    runs |o..o{ audit_log : "run_id (soft link)"
    runs |o..o{ llm_calls : "run_id (soft link)"

    users {
        uuid id PK
        varchar email UK
        varchar display_name
        varchar password_hash "argon2"
        bool is_admin
        timestamptz created_at
    }
    groups {
        uuid id PK
        varchar slug UK
        varchar name
        timestamptz created_at
    }
    memberships {
        uuid user_id PK,FK
        uuid group_id PK,FK
        varchar role "owner | member"
    }
    connections {
        uuid id PK
        uuid group_id FK
        varchar kind "gitlab | calendar | arxiv | dblp | files"
        varchar label
        jsonb config
        bytea token_encrypted "Fernet"
        timestamptz created_at
        timestamptz last_used_at
    }
    runs {
        varchar id PK "run-<12 hex>"
        uuid group_id FK
        uuid created_by FK
        text goal
        varchar status "queued | running | awaiting_approval | done | failed"
        varchar endpoint_used
        text error
        jsonb plan
        timestamptz created_at
        timestamptz updated_at
        timestamptz finished_at
    }
    run_events {
        bigint id PK
        varchar run_id FK
        varchar agent
        varchar status "waiting | working | done | error"
        text message
        int finding_count
        text link
        timestamptz at
    }
    drafts {
        uuid id PK
        varchar run_id FK,UK
        jsonb content "Draft contract"
        jsonb checked "Evidence Checker result"
        timestamptz created_at
    }
    approvals {
        uuid id PK
        varchar run_id FK
        uuid user_id FK
        varchar item_id
        varchar decision "approve | edit | reject"
        text text
        timestamptz sent_at
        timestamptz created_at
    }
    audit_log {
        bigint id PK
        timestamptz at
        uuid actor_id FK
        varchar action
        varchar run_id
        jsonb details
    }
    llm_calls {
        bigint id PK
        varchar run_id
        varchar purpose
        varchar endpoint
        varchar model
        bool ok
        int attempts
        int latency_ms
        text error
        text request_preview "masked only"
        timestamptz at
    }
    qr_items {
        uuid id PK
        varchar session_key
        varchar text "max 140"
        bool accepted
        text reason
        int gitlab_issue_iid
        timestamptz created_at
    }
    chunks {
        uuid id PK
        uuid group_id FK
        text source_url
        text text
        vector embedding "1024 dims (later)"
        timestamptz created_at
    }
```

### Tables at a glance

| Table | Purpose | Notes |
|---|---|---|
| `users` | People who can sign in | Passwords hashed with Argon2 |
| `groups` | A research group (tenant) | Everything else is scoped to a group |
| `memberships` | A user's role in a group | Composite PK; role `owner` or `member` |
| `connections` | Read-only data sources of a group | Tokens encrypted at rest |
| `runs` | One goal being worked on by the agents | Readable, unguessable ids; plan stored as JSONB |
| `run_events` | Progress events of each agent | Replayed to the browser on reconnect |
| `drafts` | The run's draft and the Evidence Checker results | One per run |
| `approvals` | A human decision on one draft item | Unique per `(run_id, item_id)`: decide once |
| `audit_log` | Who did what, when | Ids and action names only |
| `llm_calls` | Usage of every routed LLM call | Only the masked data preview, never prompts |
| `qr_items` | Audience items from the QR page | Validated, hard limit per session |
| `chunks` | Text chunks of group files with embeddings | Prepared for retrieval (pgvector) |

LangGraph also creates its own **checkpoint tables** in the same database (`python -m kyudo_api.db.checkpoint`), which store the graph state after every step.

---

## Knowledge graph

Facts live in **Apache Jena Fuseki** (TDB2), one named graph per run (`urn:kyudo:run:<run_id>`). The vocabulary reuses the W3C **PROV-O** ontology for *where, who and when*, and adds `ky:` terms only where needed. Data is validated with SHACL shapes ([`kg/shapes.ttl`](kyudo/apps/api/kyudo_api/kg/shapes.ttl)). Full vocabulary: [`kyudo/docs/kg/vocabulary.md`](kyudo/docs/kg/vocabulary.md).

```mermaid
flowchart LR
    finding["ky:Issue<br/>(a prov:Entity)"]
    source["GitLab issue URL"]
    agent["Project Agent"]
    person["Person (P1–P5)"]
    agenda["ky:AgendaItem"]

    finding -->|prov:wasDerivedFrom| source
    finding -->|prov:wasAttributedTo| agent
    finding -->|ky:about| person
    finding -->|"ky:confidence 0.92<br/>ky:verification verified<br/>ky:dueDate · prov:generatedAtTime"| finding
    agenda -->|prov:wasDerivedFrom| finding
```

**Finding kinds:** `ky:Paper`, `ky:Issue`, `ky:MergeRequest`, `ky:Deadline`, `ky:Event`, `ky:ThesisMilestone`, `ky:ActionItem`, `ky:Conference` (+ `ky:AgendaItem`).
**Verification values:** `verified`, `not_checked`, `no_source`, `suspicious`.

---

## LLM routing and privacy

Every LLM call goes through one router ([`llm/router.py`](kyudo/apps/api/kyudo_api/llm/router.py)):

```mermaid
flowchart LR
    agent["Agent"] --> mask["Pseudonymiser<br/>names · emails · matr. no.<br/>→ P1…P5"]
    mask --> limit["Rate limiter<br/>(Redis, per key:<br/>minute · hour · day · month)"]
    limit --> pick{"Pick endpoint"}
    pick -->|"inside VSR window<br/>and healthy"| vsr["VSR server"]
    pick -->|otherwise| saia["SAIA (GWDG)"]
    pick -->|local dev| ollama["Ollama"]
    pick -->|tests / CI| fake["Fake LLM"]
    vsr --> retry["Retry with backoff"]
    saia --> retry
    ollama --> retry
    fake --> retry
    retry --> unmask["Restore real names"]
    unmask --> record[("llm_calls<br/>usage + masked preview")]
    unmask --> agent
```

- **Two tiers:** a `planner` model for planning and a `fast` model for smaller tasks.
- **Structured output:** answers are parsed into Pydantic models (function calling, JSON schema or JSON mode).
- **Modes:** `LLM_MODE=auto | saia | vsr | ollama | fake`. Tests and CI always use `fake`, so they need no keys or network.

---

## API reference

All endpoints are under `/api`. Interactive docs are available at `http://localhost:8080/api/docs` (or `http://localhost:8000/api/docs` with `make api`).

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Liveness and the deployed commit (open, used by CI) |
| `GET` | `/api/health/ready` | Readiness of Postgres, Redis and Fuseki |
| `POST` | `/api/auth/login` | Sign in (session cookie) |
| `POST` | `/api/auth/logout` | Sign out |
| `GET` | `/api/auth/me` | The signed-in user |
| `GET` | `/api/people` | People of the group |
| `POST` | `/api/runs` | Start a run from a goal |
| `GET` | `/api/runs` | List runs |
| `GET` | `/api/runs/{run_id}` | One run with its status and plan |
| `GET` | `/api/runs/{run_id}/events` | Live progress (Server-Sent Events, resumable) |
| `GET` | `/api/runs/{run_id}/draft` | The checked draft (agenda, emails, issues, removed items) |
| `GET` | `/api/runs/{run_id}/provenance/{item_id}` | "Why?" for one draft item |
| `GET` | `/api/runs/{run_id}/facts/{fact_id}/provenance` | Source of one fact |
| `GET` | `/api/runs/{run_id}/graph` | The run's knowledge graph |
| `GET` | `/api/runs/{run_id}/llm` | "Behind the scenes": the run's LLM calls |
| `POST` | `/api/runs/{run_id}/decisions` | Approve, edit or reject draft items (resumes the run) |
| `POST` | `/api/qr/items` | Submit an audience item |
| `GET` | `/api/qr/status` | QR intake status |

Frontend types can be regenerated from the OpenAPI schema with `npm run gen:api`.

## Web app pages

| Route | Page |
|---|---|
| `/login` | Sign in |
| `/goal` | Write a goal, pick an example, see recent runs |
| `/run/[id]` | Live run: agent stage (2D/3D), timeline, plan, notebook, behind-the-scenes panel |
| `/runs` | Run history |
| `/inbox`, `/inbox/[id]` | Review drafts: agenda, emails, GitLab issues, removed items, "Why?" cards |
| `/memory`, `/memory/[id]` | The group's knowledge graph and fact details |
| `/qr` | QR poster and audience form |
| `/about` | About Kyudo |

---

## Tech stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS 4, TanStack Query, Cytoscape.js, Three.js / React Three Fiber, GSAP |
| **Backend** | Python 3.12, FastAPI, Uvicorn, Pydantic 2, SQLAlchemy 2 (async), Alembic, arq |
| **Agents / AI** | LangGraph (+ Postgres checkpointer), LangChain OpenAI, OpenAI-compatible endpoints (SAIA, VSR, Ollama) |
| **Data** | PostgreSQL 16 + pgvector, Redis 7, Apache Jena Fuseki (RDF, SPARQL), rdflib, pySHACL |
| **Connectors** | python-gitlab, feedparser (arXiv), DBLP API, icalendar |
| **Security** | Argon2 passwords, Fernet encryption, signed session cookies, pseudonymisation |
| **Infra** | Docker Compose, Caddy 2, AWS EC2 (Ubuntu 24.04), systemd, GitLab CI/CD, Vercel (pitch decks) |
| **Quality** | pytest, mypy, Ruff, Vitest, Testing Library, Playwright, ESLint, Prettier |

## Repository structure

```
.
├── .gitlab-ci.yml              # CI: lint, typecheck, test, build; deploy checks; pitch deploy
├── README.md
├── pitches/
│   └── pitch-2/index.html      # Pitch 2 deck (single self-contained HTML file)
└── kyudo/
    ├── Makefile                # `make help` lists every command
    ├── .env.example            # all settings, with defaults in comments
    ├── apps/
    │   ├── api/                # FastAPI backend + agent worker
    │   │   ├── kyudo_api/
    │   │   │   ├── agents/         # deadline and project rules
    │   │   │   ├── connectors/     # arXiv, DBLP, GitLab, iCal clients
    │   │   │   ├── db/             # models, migrations, checkpoints, crypto, seed
    │   │   │   ├── evals/          # scoring of golden scenarios
    │   │   │   ├── evidence/       # Evidence Checker rules, prompt-injection checks
    │   │   │   ├── graph/          # LangGraph: state, build, nodes (one per agent)
    │   │   │   ├── kg/             # knowledge graph: vocabulary, SHACL shapes, Fuseki store
    │   │   │   ├── llm/            # router, endpoints, limits, pseudonymiser
    │   │   │   ├── paper_journey/  # conference data and paper plans
    │   │   │   ├── routers/        # HTTP endpoints
    │   │   │   ├── services/       # auth, runs, events, mailer, issue tracker, QR
    │   │   │   ├── main.py         # FastAPI app
    │   │   │   └── worker.py       # arq worker
    │   │   └── tests/
    │   └── web/                # Next.js frontend
    │       ├── src/app/            # pages (App Router)
    │       ├── src/components/     # run, inbox, memory, graph, goal, shell, ui …
    │       ├── src/lib/            # API client, contracts, hooks
    │       ├── src/mocks/          # demo data for mock mode
    │       └── e2e/                # Playwright tests
    ├── data/
    │   ├── conferences.yaml
    │   └── fixtures/           # fictional demo group: GitLab, arXiv, DBLP, calendars, minutes
    ├── docs/
    │   ├── adr/graph.md        # generated agent graph
    │   ├── kg/vocabulary.md    # knowledge-graph vocabulary
    │   └── security/           # demo security checklist
    └── infra/
        ├── docker-compose.yml  # base stack
        ├── compose.override.yml# local: hot reload, host ports
        ├── compose.server.yml  # server: ports on 127.0.0.1 only
        ├── caddy/              # local and server Caddyfiles
        ├── fuseki/             # Fuseki image and dataset config
        └── scripts/            # bootstrap, deploy, autodeploy, backup, init_env
```

---

## Getting started

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) with Docker Compose
- [uv](https://docs.astral.sh/uv/) and Python 3.12
- Node.js 22 or newer
- `make`

### Run the whole stack

```bash
cd kyudo
make setup      # installs API and web dependencies and creates kyudo/.env
make dev        # builds and starts everything with hot reload
```

Open **http://localhost:8080**. Sign in with the demo user from `kyudo/.env` (`DEMO_USER_EMAIL` / `DEMO_USER_PASSWORD`). Without an LLM key, set `LLM_MODE=fake` in `.env`. Approved emails go to the local Mailpit inbox (port `58025` by default).

### Frontend only (no backend needed)

```bash
cd kyudo
make web        # Next.js with mock data on http://localhost:3000
```

### Useful commands

| Command | What it does |
|---|---|
| `make help` | List all targets |
| `make dev` / `make down` | Start / stop the Docker stack (data stays) |
| `make logs` | Follow the Docker logs |
| `make api` | API only, outside Docker (needs the stores from `make dev`) |
| `make web` | Web only, with mock data |
| `make check` | Lint, type-check and test API and web (what CI runs) |
| `make format` | Fix formatting and safe lint findings |
| `make integration` | Database, Redis and Fuseki tests against the running stack |
| `make e2e` | Playwright end-to-end tests |
| `make invite EMAIL=... NAME="..."` | Invite a person to the demo group (prints a password once) |

## Configuration

All settings live in `kyudo/.env` (created from [`kyudo/.env.example`](kyudo/.env.example) by `make setup`). **Never commit `.env`.**

| Group | Main variables |
|---|---|
| App | `APP_ENV`, `PUBLIC_BASE_URL`, `SECRET_KEY`, `FERNET_KEY`, `LOG_LEVEL` |
| Stores | `POSTGRES_*`, `DATABASE_URL`, `REDIS_URL`, `FUSEKI_URL`, `FUSEKI_ADMIN_PASSWORD` |
| LLM | `LLM_MODE`, `SAIA_*`, `VSR_*` (incl. `VSR_WINDOW`), `OLLAMA_*` |
| Connectors | `GITLAB_URL`, `GITLAB_PROJECT_ID`, `GITLAB_TOKEN` (read-only) |
| Live GitLab issues | `GITLAB_DEMO_PROJECT_ID`, `GITLAB_DEMO_TOKEN` (separate, Reporter role) |
| Accounts | `ADMIN_*`, `DEMO_USER_*`, `QR_ENABLED`, `MAIL_ALLOW_LIST` |
| Email | `SMTP_*`, `MAIL_FROM`, `MAIL_DEMO_INBOX` |
| Limits | `MAX_ACTIVE_RUNS`, `SESSION_HOURS` |
| Web | `NEXT_PUBLIC_DEMO_MOCKS`, `API_DEV_URL` |
| E2E tests | `E2E_BASE_URL`, `E2E_USER`, `E2E_PASSWORD`, `E2E_HTTP_*` |

## Testing and quality

| Area | Tools | Command |
|---|---|---|
| API unit tests | pytest (+ pytest-asyncio), fake LLM, fixtures | `cd kyudo/apps/api && uv run pytest -q` |
| API lint & types | Ruff, mypy | `uv run ruff check . && uv run mypy kyudo_api tests scripts` |
| Integration | pytest against real Postgres, Redis, Fuseki | `make integration` |
| Web unit tests | Vitest, Testing Library, jsdom | `cd kyudo/apps/web && npm run test` |
| Web lint & types | ESLint, Prettier, TypeScript | `npm run lint && npm run typecheck` |
| End-to-end | Playwright (Chromium) | `make e2e` |

Unit tests need no Docker, no network and no API keys.

## CI/CD and deployment

```mermaid
flowchart LR
    mr["Merge request → dev"] --> checks
    pushdev["Push to dev"] --> checks
    pushmain["Push to main"] --> checks
    subgraph checks["Test stage"]
        la["lint_api"]
        ta["test_api"]
        lw["lint_web"]
        tw["typecheck_web"]
        uw["test_web"]
        bw["build_web"]
    end
    checks -->|dev| stg["deploy_staging<br/>waits for staging /api/health"]
    checks -->|main| prd["deploy_prod<br/>waits for prod /api/health"]
    pitches["Change in pitches/ on main"] --> vercel["deploy_pitches → Vercel"]
```

| Environment | Branch | URL |
|---|---|---|
| Production | `main` | https://kyudo-9bowtech.de |
| Staging | `dev` | https://staging.kyudo-9bowtech.de (password-protected, not indexed) |
| Pitch decks | `main` (`pitches/`) | https://kyudo-pitches.vercel.app |

**Server setup:** `infra/scripts/bootstrap-server.sh` prepares a fresh Ubuntu 24.04 EC2 machine (updates, firewall 22/80/443, fail2ban, SSH keys only, Docker, Caddy, swap, backups). `install-autodeploy.sh` installs the pull-based deploy timer. `backup.sh` runs nightly and keeps 7 days of Postgres dumps and knowledge-graph exports.

**Pitch decks** need three CI/CD variables in **Settings → CI/CD → Variables**: `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`.
**Presenting the deck:** open the link and press `F` for fullscreen. Use `→` or `Space` for the next step, `←` to go back, `N` for speaker notes and `R` to replay a slide's animation.

## Security and privacy principles

- **Human in control:** no email or GitLab issue is sent without the user's approval; the run pauses until a person decides.
- **Traceable:** every answer shows its source, confidence and verification status ("Why?").
- **No source, no statement:** the Evidence Checker removes unsourced lines and flags suspicious ones (including prompt-injection attempts in source text).
- **Pseudonymised LLM calls:** names, emails and matriculation numbers are replaced by placeholders before leaving Kyudo.
- **Least privilege:** read-only connector tokens, a separate token for the demo GitLab project, an email allow-list.
- **Encrypted secrets:** connector tokens encrypted with Fernet; passwords hashed with Argon2.
- **Logged:** every step is recorded in the audit log and the LLM usage table (ids only, no prompt text).
- **Hardened server:** HTTPS with HSTS, security headers, no access logs (no IPs stored), databases never exposed to the internet.
- **Privacy first:** designed with GDPR and the EU AI Act in mind, with the goal of running on university servers. The demo uses only fictional people (P1–P5, `@example.org`).

## Roadmap

| Milestone | Date |
|---|---|
| Pitch 1 | 4 Nov 2026 ✅ |
| Pitch 2 | 26 Nov 2026 ✅ |
| Pitch 3: working prototype | 16 Dec 2026 ✅ |
| User tests with real users at VSR | January 2027 |
| Paper Journey agent and evaluation with golden scenarios (Phase 3) | January 2027 |
| Final Pitch | 4 Feb 2027 |

## Team: 9Bow Tech

- Shiv Manojkumar Kadiwala
- Dhaval Hitendrabhai Bhesaniya
- Khushal Vishanji Senghani
- Khushi Bharadva
- Sanjana Hebha Nandania
- Shweta Sanjay Satpute
- Savita Wadje
- Anisha Bhosale
- Tirth Jayantibhai Sardhara

**Guided by:** Maheshika Hansamalee Walpola and Dr.-Ing. Sheeba Samuel

---

*Developed as part of the Planspiel course at TU Chemnitz, winter semester 2026/27.*

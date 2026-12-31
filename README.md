# Kyudo, the research agent

**Agentic Research Assistant: AI Agents for the Daily Life of a Research Group**

Planspiel WS 2026/27 | TU Chemnitz | Group 1 | 9Bow Tech

🔗 **Live demo:** [kyudo-9bowtech.de](https://kyudo-9bowtech.de) &nbsp;·&nbsp; 🎤 **Pitch deck:** [kyudo-pitches.vercel.app/pitch-2](https://kyudo-pitches.vercel.app/pitch-2/)

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1C3C3C?logo=langchain&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

---

## Table of contents

1. [About the project](#about-the-project)
2. [Who it is for](#who-it-is-for)
3. [Key features](#key-features)
4. [The agents](#the-agents)
5. [System architecture](#system-architecture)
6. [How the agents work together](#how-the-agents-work-together)
7. [Database design](#database-design)
8. [Tech stack](#tech-stack)
9. [Repository structure](#repository-structure)
10. [Getting started](#getting-started)
11. [Configuration](#configuration)
12. [Testing](#testing)
13. [Deployment](#deployment)
14. [Security and privacy](#security-and-privacy)

---

## About the project

A research group works across many tools at once: GitLab for code, email for coordination, separate places for papers, meeting notes, deadlines and teaching material. Keeping track of all of it takes time away from the research itself.

**Kyudo** is a team of AI agents that takes over this coordination work. You describe a goal, for example *"Prepare Thursday's group meeting"*. The agents plan the steps, collect the relevant information from the group's tools and return a draft you can check and approve. All agents share one group **knowledge graph**, so what one agent learns is available to the others, and every fact keeps a link to its source.

> **No source, no statement.** Before anything reaches the user, the Evidence Checker removes every line it cannot trace back to a real source.

## Who it is for

| Group | Typical needs |
|---|---|
| **Professors** | Overview of the quality and progress of department projects |
| **PhD researchers** | Papers, experiments and conference deadlines |
| **Student assistants** | Literature surveys, project tasks and course material |

The first pilot runs with the VSR group at TU Chemnitz.

## Key features

- 🎯 **Goal in, plan out:** one sentence becomes a plan for the right agents.
- ⚡ **Parallel agents:** research, project, teaching and student agents collect facts at the same time.
- 🔎 **Sourced answers:** every agenda line and email shows where it came from and how confident Kyudo is.
- ✅ **Human approval:** nothing is sent until a person approves, edits or rejects each item.
- 📡 **Live progress:** watch every agent step in real time.
- 🧠 **Group memory:** facts are stored in a knowledge graph you can explore in 2D and 3D.
- 🛡️ **Privacy by design:** names and emails are hidden before any AI model sees them.

## The agents

| # | Agent | Role |
|---|---|---|
| 01 | Coordinator | Turns a goal into a plan and delegates the work to the other agents |
| 02 | Student Agent | Tracks student theses, abstracts and their deadlines |
| 03 | Project Agent | Follows project progress, open issues and merge requests in GitLab |
| 04 | Research Agent | Finds and summarises relevant papers from arXiv and DBLP |
| 05 | Teaching Agent | Finds course deadlines such as exercise sheets |
| 06 | Meeting Agent | Reads the last minutes and writes the agenda |
| 07 | Communication Agent | Drafts emails and follow-ups |
| 08 | Paper Journey | Guides a paper from topic to submission (in progress) |
| 09 | Evidence Checker | Checks every statement against its source before anything reaches the user |

---

## System architecture

```mermaid
flowchart LR
    user(["👤 User"])
    web["🖥️ Web App<br/>Next.js"]
    api["⚙️ API<br/>FastAPI"]
    worker["🤖 Agents<br/>LangGraph"]
    db[("🐘 PostgreSQL")]
    redis[("⚡ Redis")]
    kg[("🧠 Knowledge Graph<br/>Fuseki")]
    llm["✨ AI Models<br/>SAIA · VSR"]
    tools["🔗 Group Tools<br/>GitLab · arXiv · Calendar"]

    user --- web --- api
    api --- db
    api --- redis
    redis --- worker
    worker --- kg
    worker --- llm
    worker --- tools

    classDef blue fill:#4F8EF7,stroke:#2B6CD4,color:#fff
    classDef green fill:#34C38F,stroke:#1F9A6D,color:#fff
    classDef purple fill:#8E6CEF,stroke:#6A4BC9,color:#fff
    classDef orange fill:#F7A23B,stroke:#D4811C,color:#fff
    classDef pink fill:#EF5DA8,stroke:#C93F87,color:#fff
    class user,web blue
    class api,worker green
    class db,redis,kg purple
    class llm pink
    class tools orange
```

| Part | What it does |
|---|---|
| 🖥️ **Web App** | Where users write goals, watch the agents and approve drafts |
| ⚙️ **API** | Handles sign-in, starts runs and sends live updates to the browser |
| 🤖 **Agents** | Run in the background and do the actual work |
| 🐘 **PostgreSQL** | Stores users, runs, drafts and approvals |
| ⚡ **Redis** | Job queue and live progress messages |
| 🧠 **Knowledge Graph** | Stores every fact together with its source |
| ✨ **AI Models** | University-hosted language models (SAIA by GWDG, VSR server) |
| 🔗 **Group Tools** | Where the information comes from (read-only) |

All parts run in Docker containers behind a Caddy web server.

## How the agents work together

```mermaid
flowchart TD
    goal(["🎯 Goal"])
    coord["🧭 Coordinator"]
    research["📚 Research"]
    project["🛠️ Project"]
    teaching["🎓 Teaching"]
    student["🧑‍🎓 Student"]
    meeting["🗓️ Meeting"]
    comm["✉️ Communication"]
    evidence["🔍 Evidence Checker"]
    approval["✋ Human Approval"]
    done(["📤 Send"])

    goal --- coord
    coord --- research & project & teaching & student
    research & project & teaching & student --- meeting
    meeting --- comm --- evidence --- approval --- done

    classDef start fill:#4F8EF7,stroke:#2B6CD4,color:#fff
    classDef lead fill:#8E6CEF,stroke:#6A4BC9,color:#fff
    classDef collect fill:#34C38F,stroke:#1F9A6D,color:#fff
    classDef write fill:#F7A23B,stroke:#D4811C,color:#fff
    classDef check fill:#EF5DA8,stroke:#C93F87,color:#fff
    class goal,done start
    class coord lead
    class research,project,teaching,student collect
    class meeting,comm write
    class evidence,approval check
```

1. **Plan:** the Coordinator reads the goal and decides which agents are needed.
2. **Collect:** the collecting agents (green) search the group's tools at the same time.
3. **Write:** the Meeting and Communication agents turn the facts into an agenda and email drafts.
4. **Check:** the Evidence Checker removes anything without a source.
5. **Approve:** the run pauses until a person approves. Only approved items are sent.

---

## Database design

```mermaid
erDiagram
    USERS ||--o{ MEMBERSHIPS : has
    GROUPS ||--o{ MEMBERSHIPS : has
    GROUPS ||--o{ CONNECTIONS : owns
    GROUPS ||--o{ RUNS : owns
    USERS ||--o{ RUNS : starts
    RUNS ||--o{ RUN_EVENTS : logs
    RUNS ||--|| DRAFTS : produces
    RUNS ||--o{ APPROVALS : gets
    USERS ||--o{ APPROVALS : makes

    USERS {
        uuid id PK
        string email
        string display_name
        bool is_admin
    }
    GROUPS {
        uuid id PK
        string slug
        string name
    }
    MEMBERSHIPS {
        uuid user_id FK
        uuid group_id FK
        string role
    }
    CONNECTIONS {
        uuid id PK
        uuid group_id FK
        string kind
        bytes token_encrypted
    }
    RUNS {
        string id PK
        uuid group_id FK
        text goal
        string status
        json plan
    }
    RUN_EVENTS {
        int id PK
        string run_id FK
        string agent
        string status
        text message
    }
    DRAFTS {
        uuid id PK
        string run_id FK
        json content
        json checked
    }
    APPROVALS {
        uuid id PK
        string run_id FK
        uuid user_id FK
        string decision
    }
```

| Table | Stores |
|---|---|
| `users` | People who can sign in (passwords hashed with Argon2) |
| `groups` | Research groups |
| `memberships` | Which user belongs to which group, and their role |
| `connections` | The group's data sources (tokens are encrypted) |
| `runs` | Each goal and its status: queued, running, awaiting approval, done or failed |
| `run_events` | Progress messages from each agent |
| `drafts` | The agenda and email drafts, plus the Evidence Checker result |
| `approvals` | Each person's decision: approve, edit or reject |

Supporting tables: `audit_log` (who did what and when), `llm_calls` (usage of the AI models, no prompt text), `qr_items` (audience input at pitches) and `chunks` (file text for search, planned).

---

## Tech stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS, Three.js, Cytoscape.js |
| **Backend** | Python 3.12, FastAPI, SQLAlchemy, Alembic, arq |
| **AI / Agents** | LangGraph, LangChain, OpenAI-compatible models (SAIA, VSR, Ollama) |
| **Data** | PostgreSQL 16 + pgvector, Redis 7, Apache Jena Fuseki (RDF) |
| **Infrastructure** | Docker Compose, Caddy, AWS EC2, GitLab CI/CD, Vercel |
| **Testing** | pytest, Vitest, Playwright, Ruff, mypy, ESLint |

## Repository structure

```
.
├── .gitlab-ci.yml          # CI/CD pipeline
├── README.md
├── pitches/                # pitch decks (HTML)
└── kyudo/
    ├── Makefile            # all commands: `make help`
    ├── .env.example        # settings template
    ├── apps/
    │   ├── api/            # FastAPI backend and agents
    │   └── web/            # Next.js frontend
    ├── data/fixtures/      # fictional demo data
    ├── docs/               # agent graph, vocabulary, security checklist
    └── infra/              # Docker, Caddy and server scripts
```

## Getting started

**You need:** Docker, [uv](https://docs.astral.sh/uv/) with Python 3.12, Node.js 22+ and `make`.

```bash
cd kyudo
make setup      # install everything and create kyudo/.env
make dev        # start the whole app
```

Open **http://localhost:8080** and sign in with the demo user from `kyudo/.env`. Without an AI model key, set `LLM_MODE=fake` in `.env`.

To run only the frontend with mock data (no backend needed):

```bash
cd kyudo
make web        # http://localhost:3000
```

| Command | What it does |
|---|---|
| `make help` | List all commands |
| `make dev` / `make down` | Start or stop the app |
| `make logs` | Show the logs |
| `make check` | Lint, type-check and test everything |
| `make e2e` | Run the browser tests |

## Configuration

All settings live in `kyudo/.env`, created from [`kyudo/.env.example`](kyudo/.env.example). **Never commit `.env`.**

| Group | Main settings |
|---|---|
| App | `APP_ENV`, `SECRET_KEY`, `FERNET_KEY` |
| Databases | `POSTGRES_PASSWORD`, `FUSEKI_ADMIN_PASSWORD` |
| AI models | `LLM_MODE`, `SAIA_API_KEY`, `VSR_BASE_URL` |
| GitLab | `GITLAB_URL`, `GITLAB_PROJECT_ID`, `GITLAB_TOKEN` (read-only) |
| Email | `SMTP_HOST`, `SMTP_USER`, `MAIL_ALLOW_LIST` |
| Demo | `DEMO_USER_EMAIL`, `DEMO_USER_PASSWORD`, `NEXT_PUBLIC_DEMO_MOCKS` |

## Testing

```bash
cd kyudo
make check      # unit tests, linting and type checks for API and web
make e2e        # end-to-end browser tests with Playwright
```

Unit tests need no Docker, no network and no API keys. They use a fake AI model.

## Deployment

| Environment | Branch | URL |
|---|---|---|
| Production | `main` | https://kyudo-9bowtech.de |
| Staging | `dev` | https://staging.kyudo-9bowtech.de (password-protected) |
| Pitch decks | `main` | https://kyudo-pitches.vercel.app |

Every push runs the GitLab CI checks. The AWS server checks GitLab every minute and deploys new commits automatically: `dev` goes to staging and `main` goes to production. Pitch decks are deployed to Vercel.

## Security and privacy

- **Human in control:** no email or GitLab issue is sent without approval.
- **Traceable:** every answer shows its source and confidence.
- **No source, no statement:** unsourced lines are removed before the user sees them.
- **Hidden personal data:** names, emails and student numbers are replaced with placeholders before an AI model sees them.
- **Encrypted secrets:** tokens are encrypted and passwords are hashed.
- **Logged:** every step is recorded.
- **GDPR-minded:** designed with GDPR and the EU AI Act in mind. The demo uses only fictional people.

---

*Developed as part of the Planspiel course at TU Chemnitz, winter semester 2026/27.*

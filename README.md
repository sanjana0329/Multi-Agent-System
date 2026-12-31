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

![Kyudo: write one goal, the agents do the rest](kyudo/docs/screenshots/goal.png)

---

## Table of contents

1. [About the project](#about-the-project)
2. [Who it is for](#who-it-is-for)
3. [The agents](#the-agents)
4. [Architecture](#architecture)
5. [Database design](#database-design)
6. [Inside the app](#inside-the-app)
7. [Tech stack](#tech-stack)
8. [Repository structure](#repository-structure)
9. [Getting started](#getting-started)
10. [Configuration](#configuration)
11. [Testing](#testing)
12. [Deployment](#deployment)
13. [Security and privacy](#security-and-privacy)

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

## Architecture

### System overview

<p align="center">
  <img src="kyudo/docs/diagrams/system-overview.png" alt="System overview" width="900">
</p>

| Part | What it does |
|---|---|
| **Browser UI** | Where users write goals, watch the agents and approve drafts |
| **FastAPI** | Sign-in, starts runs, streams live progress to the browser (SSE) |
| **LangGraph worker** | Runs the agents in the background, outside the web process |
| **Redis** | Job queue, live progress messages, rate limits for the AI models |
| **PostgreSQL** | Users, runs, drafts and approvals; saves paused runs so they survive restarts |
| **Knowledge graph** | Every fact together with its source (Apache Jena Fuseki, RDF, PROV-O) |
| **LLM router** | University-hosted language models; names are masked before anything is sent |
| **Connectors** | Read-only access to GitLab, arXiv, DBLP, calendars and group files |

All parts run in Docker containers behind a Caddy web server.

### The agent graph (what LangGraph executes)

<p align="center">
  <img src="kyudo/docs/diagrams/agent-graph.png" alt="Agent graph" width="620">
</p>

1. **Plan:** the Coordinator reads the goal and sends one job to each agent it needs.
2. **Collect:** the Research, Project, Teaching and Student agents work at the same time. Every finding keeps its source.
3. **Write:** the Meeting, Communication and Issues steps turn the findings into an agenda, emails and GitLab issues.
4. **Check:** the Evidence Checker removes every line without a source and shows it as struck through.
5. **Approve:** the run pauses until a person approves, edits or rejects each item. Only approved items are sent.

### One run, end to end

<p align="center">
  <img src="kyudo/docs/diagrams/run-sequence.png" alt="One run, end to end" width="900">
</p>

### Provenance of a single fact

<p align="center">
  <img src="kyudo/docs/diagrams/fact-provenance.png" alt="Provenance of a single fact" width="900">
</p>

Every fact is stored in the knowledge graph with where it came from, which agent found it, when, and how sure Kyudo is. This chain is what the app's **"Why is this here?"** panel shows. The vocabulary is documented in [`kyudo/docs/kg/vocabulary.md`](kyudo/docs/kg/vocabulary.md).

---

## Database design

<p align="center">
  <img src="kyudo/docs/diagrams/database.png" alt="Database design" width="900">
</p>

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

## Inside the app

**Live run.** The Coordinator plans the work, the collecting agents read the group's sources at the same time, and the agenda is written from the facts they found.

![Live run](kyudo/docs/screenshots/live-run.png)

**Review and approve.** Every line has a "Why is this here?" card with its source, the agent that found it and a confidence score. The Evidence Checker has already struck through a line no agent could source. Nothing is sent until you approve.

![Inbox with the Why panel](kyudo/docs/screenshots/inbox-why.png)

**Shared memory.** Each fact links back to its source and forward to every draft that uses it.

![Shared memory](kyudo/docs/screenshots/memory.png)

> All people and data in the demo are fictional.

---

## Tech stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS, Three.js, Cytoscape.js |
| **Backend** | Python 3.12, FastAPI, SQLAlchemy, Alembic, arq |
| **AI / Agents** | LangGraph (`StateGraph`, `Send`, `interrupt`, Postgres checkpointer), LangChain, OpenAI-compatible models (SAIA, VSR, Ollama) |
| **Knowledge graph** | Apache Jena Fuseki, RDF (rdflib), SPARQL, SHACL (pySHACL), W3C PROV-O |
| **Data** | PostgreSQL 16 + pgvector, Redis 7 |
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
    ├── docs/
    │   ├── diagrams/       # README diagrams (Mermaid sources + PNG)
    │   ├── screenshots/    # README screenshots
    │   ├── adr/            # generated agent graph
    │   ├── kg/             # knowledge-graph vocabulary
    │   └── security/       # demo security checklist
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

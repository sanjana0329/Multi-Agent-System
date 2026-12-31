# Kyudo, the research agent

**Agentic Research Assistant: AI Agents for the Daily Life of a Research Group**

Planspiel WS 2026/27 | TU Chemnitz | Group 1 | 9Bow Tech

🔗 **Live pitch deck:** [kyudo-pitches.vercel.app/pitch-2](https://kyudo-pitches.vercel.app/pitch-2/)

---

## About the project

A research group works across many tools at once: GitLab for code, email for coordination, separate places for papers, meeting notes, deadlines and teaching material. Keeping track of all of it takes time away from the research itself.

**Kyudo** is a team of AI agents that takes over this coordination work. You describe a goal, and the agents plan the steps, collect the relevant information from the group's tools and return a result you can check and approve. All agents share one group knowledge graph, so what one agent learns is available to the others.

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
| 03 | Project Agent | Follows project progress and open issues in GitLab |
| 04 | Research Agent | Finds and summarises relevant papers |
| 05 | Teaching Agent | Prepares course material such as exercise sheets |
| 06 | Meeting Agent | Prepares agendas and records action items |
| 07 | Communication Agent | Drafts emails and follow-ups |
| 08 | Paper Journey | Guides a paper from topic to submission: venues, deadlines, writing plan, progress |
| 09 | Evidence Checker | Checks every statement against its source before anything reaches the user |

## Principles

- **Human in control:** no action is taken without the user's approval.
- **Traceable:** every answer can show its source and confidence.
- **Role-based access:** each person sees only what they need.
- **Logged:** every step is recorded.
- **Privacy first:** designed with GDPR and the EU AI Act in mind, with the goal of running on university servers.

## Roadmap

| Milestone | Date |
|---|---|
| Pitch 1 | 4 Nov 2026 ✅ |
| Pitch 2 | 26 Nov 2026 |
| Pitch 3: working prototype | 16 Dec 2026 |
| User tests with real users at VSR | January 2027 |
| Final Pitch | 4 Feb 2027 |

## Repository structure

```
9bow-tech/
├── .gitlab-ci.yml        # deploys pitches/ to Vercel on every push to main
├── README.md
└── pitches/
    └── pitch-2/
        └── index.html    # Pitch 2 deck (single self-contained HTML file)
```

The product code (frontend, agents and backend) will be added in an `app/` folder as development starts.

## Deployment

Pitch decks are deployed automatically with GitLab CI/CD:

1. Any change pushed to `main` inside `pitches/` starts the pipeline.
2. The pipeline uploads the folder to Vercel with the Vercel CLI.
3. The live link updates after about two minutes.

The pipeline needs three CI/CD variables in **Settings → CI/CD → Variables**: `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`.

**Presenting the deck:** open the link in a browser and press `F` for fullscreen. Use `→` or `Space` for the next step, `←` to go back, `N` for speaker notes and `R` to replay a slide's animation.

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
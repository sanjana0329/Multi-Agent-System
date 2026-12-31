# Kyudo agent graph

Generated from `kyudo_api/graph/build.py` with `uv run python -m kyudo_api.graph.build`. Do not edit by hand.

```mermaid
---
config:
  flowchart:
    curve: linear
---
graph TD;
	__start__([<p>__start__</p>]):::first
	coordinator(coordinator)
	research(research)
	project(project)
	teaching(teaching)
	student(student)
	meeting(meeting)
	communication(communication)
	issues(issues)
	evidence(evidence)
	approval(approval)
	send(send)
	__end__([<p>__end__</p>]):::last
	__start__ --> coordinator;
	approval --> send;
	communication --> issues;
	coordinator -.-> meeting;
	coordinator -.-> project;
	coordinator -.-> research;
	coordinator -.-> student;
	coordinator -.-> teaching;
	evidence --> approval;
	issues --> evidence;
	meeting --> communication;
	project --> meeting;
	research --> meeting;
	student --> meeting;
	teaching --> meeting;
	send --> __end__;
	classDef default fill:#f2f0ff,line-height:1.2
	classDef first fill-opacity:0
	classDef last fill:#bfb6fc
```

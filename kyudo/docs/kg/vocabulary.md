# Kyudo knowledge-graph vocabulary

Kyudo stores every fact with its source. We reuse the W3C provenance ontology
[PROV-O](https://www.w3.org/TR/prov-o/) for *where, who and when*, and only add `ky:` terms
for what PROV-O does not cover.

- Namespace: `ky:` = `https://9bow-tech.de/kyudo#` · `prov:` = `http://www.w3.org/ns/prov#`
- Code: `kyudo_api/kg/vocab.py` (constants, `FINDING_CLASSES`, `load_shapes()`)
- Definitions and rules: `kyudo_api/kg/shapes.ttl` (every `ky:` term has an `rdfs:label` and `rdfs:comment`)

## Classes

Every class is a `prov:Entity`. The first eight are the kinds of `Finding` (`FINDING_CLASSES`).

| Term | `Finding.kind` | Meaning |
|---|---|---|
| `ky:Paper` | `paper` | A publication found on arXiv or DBLP. |
| `ky:Issue` | `issue` | A GitLab issue: a bug, task or question in a project. |
| `ky:MergeRequest` | `merge_request` | A GitLab merge request: proposed code waiting for review. |
| `ky:Deadline` | `deadline` | A date by which something must be handed in. |
| `ky:Event` | `event` | A calendar entry such as a meeting, talk or lecture. |
| `ky:ThesisMilestone` | `thesis_milestone` | A step in a student's thesis, such as the abstract or the final hand-in. |
| `ky:ActionItem` | `action_item` | A task someone agreed to do, taken from meeting minutes. |
| `ky:Conference` | `conference` | A conference or workshop the group may submit to. |
| `ky:AgendaItem` | – | One line of a meeting agenda, built from one or more findings. |

## Properties

| Term | Value | Meaning |
|---|---|---|
| `prov:wasDerivedFrom` | link (IRI) | The source the fact was read from, e.g. a GitLab issue URL. |
| `prov:wasAttributedTo` | link (IRI) | The agent that found the fact. |
| `prov:generatedAtTime` | `xsd:dateTime` | When the source was read (with timezone). |
| `ky:confidence` | number 0..1 | How sure we are that the fact is right. |
| `ky:verification` | text | Evidence Checker result: `verified`, `not_checked`, `no_source` or `suspicious`. |
| `ky:dueDate` | `xsd:date` | The day the fact is due, if it has one. |
| `ky:about` | link (IRI) | The person or thing the fact or agenda item is about. |
| `ky:reason` | text | Why the fact matters, e.g. "due Fri 18 Dec". |

## The rule: no source, no statement

`ky:FindingShape` (SHACL) checks every node of the eight finding classes. A finding is valid only with
exactly one `prov:wasDerivedFrom` (a link), exactly one `prov:wasAttributedTo` (a link), exactly one
`prov:generatedAtTime` (`xsd:dateTime`) and exactly one `ky:confidence` between 0 and 1.

## Example

A valid finding (fictional demo data):

```turtle
@prefix ky:   <https://9bow-tech.de/kyudo#> .
@prefix prov: <http://www.w3.org/ns/prov#> .
@prefix xsd:  <http://www.w3.org/2001/XMLSchema#> .

<urn:kyudo:fact:gitlab-issue-14> a ky:Issue ;
    prov:wasDerivedFrom <https://gitlab.example.org/vsr/kyudo/-/issues/14> ;
    prov:wasAttributedTo <urn:kyudo:agent:project> ;
    prov:generatedAtTime "2026-12-14T09:30:00+01:00"^^xsd:dateTime ;
    ky:confidence 0.9 ;
    ky:dueDate "2026-12-18"^^xsd:date ;
    ky:reason "due Fri 18 Dec" .
```

Remove the `prov:wasDerivedFrom` line and validation fails with
"No source, no statement: a finding needs exactly one source link."

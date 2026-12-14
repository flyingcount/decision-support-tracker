# Architecture documentation status (MVP)

**Product posture:** Decision Quality Platform (not Decision Workspace OS).

**Build progress:** M1–M5 (Foundation through Record & Learn) are implemented in `apps/web`.

## Authoritative for MVP

| Document | Role |
| --- | --- |
| [mvp-realignment-review.md](mvp-realignment-review.md) | Approved product direction and drift verdict |
| [mvp-rebaseline.md](mvp-rebaseline.md) | Operational MVP baseline: refactor map, revised domain/architecture/data/API/UI cuts |
| [../backlog/mvp-m1-m5.md](../backlog/mvp-m1-m5.md) | **Sole active backlog** (M1–M5) |

Read in that order when starting implementation or planning sessions.

## Preserved technical decisions

These remain approved and must not be abandoned without a new ADR:

- Modular monolith
- Postgres
- Operator sovereignty
- Immutable DecisionRecord
- Async LLM execution
- LLM Port abstraction
- Session snapshotting
- Structured outputs
- Auditability

## Superseded for MVP scope

Prior planning artifacts (architecture, data, API, UI, and E1–E9 backlog designs produced before the Realignment Review) are **superseded for MVP scope**. They may retain useful detail for Phase 2+, but they must not drive the MVP build.

Do not treat Workspace OS concepts as required:

- Advisors / invitations / guest authz
- Evidence Vault as a first-class MVP module
- Commitments / Execute / task-manager inbox
- Kanban Decision Board as primary UX
- Rich Profile / Memory retrieval OS
- Nine-module “personal OS” service map

## MVP spine (canonical)

1. Decision  
2. Council Architect (Interview → CouncilSpecification)  
3. Deliberation Engine (DeliberationReport)  
4. Assessment Engine (AssessmentReport)  
5. Decision Record (immutable)  
6. Learning Engine (OutcomeReview, Assumptions, Lessons)

**Success metric:** Real decisions through this loop with improved decision quality—not feature count.

# Decision Council OS — MVP Re-Baselining

**Authority:** MVP Realignment Review (approved).  
**Shift:** Decision Workspace OS → **Decision Quality Platform**.  
**Constraint:** No greenfield replacement architecture. Conceptual refactor of existing plans. Preserve approved technical ADRs.

**Preserved ADRs (unchanged):** Modular monolith · Postgres · Operator sovereignty · Immutable DecisionRecord · Async LLM · LLM Port · Session snapshotting · Structured outputs · Auditability.

**Objective:** Validate whether the Architect → Deliberation → Assessment → Learning loop creates better decisions. Not feature completeness.

---

## What Stays

- Modular monolith + Postgres + LLM Port + async jobs/outbox pattern
- Operator-only decision authority; immutable DecisionRecord
- Snapshotted deliberation inputs; structured LLM outputs; audit-oriented history
- Thin Decision container; Outcome Review as learning gate
- Foundation: single Operator principal, persistence, in-process worker acceptable

## What Moves To Phase 2

- Evidence Vault (files, freshness, archive)
- Rich Profile + Memory retrieval into prompts
- SeatDefinition productization / catalog management UX
- DecisionRecord supersession chains (UI/product depth)
- Separate `apps/worker` deployable; self-host hardening pack
- Full REST breadth, idempotency program, OpenAPI completeness
- Experiments aggregate
- Kanban Decision Board as primary navigation

## What Is Removed (from active MVP plans)

- Advisors, invitations, advisor shell, guest capability matrix
- Commitments / Execute / reminder-as-task-manager inbox
- Personal CRM / multi-principal collab
- “OS command center” Home as a product pillar
- Long workflow status matrix as a first-class product surface
- Epics E3 / E7 / Execute half of E6 / E8 OS / E9 as driving backlogs

---

## 1. Artifact refactor map

### Architecture plan

| Action | Items |
| --- | --- |
| **Unchanged** | Modular monolith; Operator sovereignty; Record immutability; async council; LLM Port; snapshots; structured perspectives; single-tenant self-host posture |
| **Rename** | “Decision Workspace” module → **Architect** (interview + spec); “Council Orchestrator” outputs → **DeliberationReport**; add **Assessment** context; “Profile & Memory OS” → thin **Learning** |
| **Simplify** | Lifecycle statuses; module count; UI/API to linear spine; in-process jobs |
| **Defer** | Evidence module; Integrations/Reminders; Profile retrieval; Seat catalog product |
| **Remove** | Advisor/Invitation domain; Commitment/Execute; dual-shell product story |

### Data layer plan

| Action | Items |
| --- | --- |
| **Unchanged** | `operators`, `decisions`, `decision_records` (+ immutability trigger), `outbox_messages`, UUID/timestamptz/jsonb patterns |
| **Rename** | `council_sessions` + `perspectives` → storage machinery under **DeliberationReport** (report row + child perspectives OK) |
| **Simplify** | Drop advisor/invite/commitment/evidence_file from MVP migrations |
| **Defer** | `evidence*`, `commitments`, `invitations*`, `advisors`, multi-subject `auth_sessions`, rich `memory_items` retrieval, rich `profiles` |
| **Remove (MVP schema)** | Advisor/commitment/evidence-file tables as required |

### API plan

| Action | Items |
| --- | --- |
| **Unchanged** | `/v1` JSON; error envelope; Operator principal; `202` async deliberation; Record sync POST |
| **Rename** | Frame/criterion-set routes → Spec routes; session GET → DeliberationReport; add AssessmentReport resources |
| **Simplify** | One linear resource set; list pagination only where needed |
| **Defer** | Evidence, invitations, commitments, memory CRUD, profile, seat-definition admin, advisor advice |
| **Remove** | Advisor-scoped auth matrix; Execute APIs |

### UI plan

| Action | Items |
| --- | --- |
| **Unchanged** | Operator shell (minimal); Decide modal; SessionProgress idea; Record read-only; Outcome Review form |
| **Rename** | Frame/Options tabs → **Architect Interview** + **Spec** views; Council → **Deliberation Report**; add **Assessment Report** step |
| **Simplify** | Single Decision journey stepper; no Board/kanban; no Adv.* |
| **Defer** | Evidence library, Profile, Memory browser, Invites, Settings seats, Home inbox badges |
| **Remove** | Advisor screens; Execute/Commitments; Transition-matrix-as-product |

### Backlog plan

| Action | Items |
| --- | --- |
| **Replace** | E1–E9 with **M1–M5** only ([docs/backlog/mvp-m1-m5.md](../backlog/mvp-m1-m5.md)) |
| **Remove** | E3, E7, Execute stories, E8 OS, E9 as active epics |

---

## 2. Architecture refactoring

### Existing concepts to keep

Decision · DecisionRecord · OutcomeReview · Operator · LLM Port · Outbox/async seat runs · Snapshot of inputs at deliberation start · Structured seat outputs · Auditability of records

### Existing concepts to rename

| From | To |
| --- | --- |
| Frame (+ loose Options/CriterionSet as workspace center) | Inputs absorbed into **CouncilSpecification** (and Architect Interview) |
| CouncilSession (user-facing) | **Deliberation** run producing **DeliberationReport** |
| Perspective (keep as child) | Child of DeliberationReport |
| “Decision Workspace” | **Architect** capability |
| MemoryItem (OS memory) | **Lesson** (Learning Engine; thin) |

### Existing concepts to defer

Evidence · SeatDefinition admin · Profile · Memory retrieval · Commitment · Invitation · Advisor · Experiment · Supersession product depth · dual web/worker

### Existing concepts to remove (active MVP)

Advisor collaboration model · Commitments/Execute · Invitation CRM · Kanban Board primacy · Guest authz

### New first-class aggregates

| Aggregate | How it fits |
| --- | --- |
| **CouncilSpecification** | Replaces Frame/Options/Criteria as the authoritative pre-deliberation artifact. Owned by **Architect**. Snapshotted into deliberation (preserves snapshot ADR). |
| **DeliberationReport** | Application-facing result of Council Orchestrator; session metadata + structured perspectives (+ optional synthesis). Assessment reads this, not raw job state. |
| **AssessmentReport** | New **Assessment** module (was missing). Consumes Specification + DeliberationReport; structured scores/tradeoffs/recommendation-to-operator (non-binding). |
| **Assumption** | Belongs to Decision (and/or Spec); Learning Engine updates confidence at Outcome Review. Thin entity—not a subsystem. |

**Spine flow (modules):**

Architect → (writes Spec) → Deliberation → (writes DeliberationReport) → Assessment → (writes AssessmentReport) → Recording → (DecisionRecord) → Learning → (OutcomeReview, Assumption/Lesson updates).

---

## 3. Revised Domain Model (MVP)

**Actors:** Operator only.

### Aggregates / entities

| Name | Role |
| --- | --- |
| **Decision** | Question/context; short status |
| **CouncilSpecification** | Problem framing, options under test, constraints, seat charges, success criteria, linked assumptions |
| **Assumption** | Statement, initial confidence, status |
| **DeliberationReport** | Snapshot ref, status, perspectives[], optional synthesis |
| **AssessmentReport** | Scores/tradeoffs, risks, non-binding recommendation, confidence |
| **DecisionRecord** | Chosen option(s), rationale, dissent; immutable |
| **OutcomeReview** | Verdict vs expectations; lesson notes; assumption updates |
| **Lesson** | Optional distilled note from review (thin; no retrieval engine in MVP) |

### MVP lifecycle

```text
draft → specifying → deliberating → assessing → decided → reviewed
(+ abandoned if needed)
```

### Invariants kept

- Operator-only DecisionRecord
- Record append-only
- Deliberation async
- Snapshots at deliberation start
- Structured outputs
- Assessment/Deliberation never auto-decide

---

## 4. Revised MVP Architecture (delta)

Keep monolith layers: **UI → Application → Domain ← Infrastructure**.

### MVP modules (replace nine-module OS map)

1. Foundation (Operator, DB, outbox, LLM Port)
2. Architect
3. Deliberation
4. Assessment
5. Recording
6. Learning

### Runtime

One web process; LLM jobs in-process or same codebase worker. No Phase-2 ops split required for MVP.

```mermaid
flowchart LR
  Architect --> Spec[CouncilSpecification]
  Spec --> Deliberation
  Deliberation --> DRep[DeliberationReport]
  DRep --> Assessment
  Assessment --> ARep[AssessmentReport]
  ARep --> Recording
  Recording --> Record[DecisionRecord]
  Record --> Learning
  Learning --> Review[OutcomeReview]
```

---

## 5. Revised MVP Data Model

### Tables that remain (MVP)

`operators` · `decisions` · `decision_records` · `outbox_messages`

### Tables to add/reshape (MVP)

| Table | Notes |
| --- | --- |
| `council_specifications` | MVP: one current spec per decision |
| `assumptions` | Linked to decision (and/or spec) |
| `deliberation_reports` | User-facing deliberation artifact |
| `perspectives` | Child of `deliberation_reports`; UNIQUE `(report_id, seat_key)` |
| `assessment_reports` | Post-deliberation assessment |
| `outcome_reviews` | Learning gate |
| `lessons` | Optional thin |

### Tables → Phase 2+

`evidence`, `evidence_links` · rich `profiles` · `memory_items` (retrieval) · `seat_definitions` (hardcode seats in MVP config) · `commitments` · supersession extras beyond basic Record

### Tables unnecessary for MVP

`advisors` · `invitations` · `invitation_decision_scopes` · advisor `auth_sessions` subject types · `commitments` · evidence file pipeline tables

Full DDL is out of scope for this document; later migrations follow this cut.

---

## 6. Revised MVP API Surface

Minimum surface for **Decision → Architect → Deliberation → Assessment → Record → Review**:

| Area | MVP endpoints (conceptual) | Deferred |
| --- | --- | --- |
| Me/Decision | `GET /me`; `POST/GET /decisions`; `GET /decisions/{id}` | Board filters, tags sprawl |
| Architect | Interview step messages; `GET/PUT .../specification` | Separate frame/options/criteria resources |
| Deliberation | `POST .../deliberations` (`202`); `GET .../deliberations/{id}` (report) | Rich cancel UX; seat admin |
| Assessment | `POST .../assessments`; `GET .../assessments/{id}` | Alternative scoring modes |
| Record | `POST .../records`; `GET .../records` | Supersede API |
| Learning | `POST/GET .../outcome-reviews`; `GET/PATCH .../assumptions`; `POST .../lessons` | Memory search |

**Deferred entire areas:** Evidence, invitations, commitments, profile, advice, seat-definitions CRUD.

**Keep:** Error envelope; invariant codes (e.g. decide only via Record); async `202` for deliberation. Assessment may be sync or async—prefer async if LLM-bound.

---

## 7. Revised MVP UI

### Target journey

Decision → Architect Interview → Council Specification → Deliberation Report → Assessment Report → Decision Record → Outcome Review

### MVP screens

| Screen | Role |
| --- | --- |
| `Op.DecisionList` | Minimal list/create (not kanban) |
| `Op.DecisionJourney` | Stepper shell for one Decision |
| `Op.ArchitectInterview` | Guided interview |
| `Op.Specification` | View/edit CouncilSpecification |
| `Op.DeliberationReport` | Progress + report |
| `Op.AssessmentReport` | Tradeoffs + recommendation |
| `Op.Record` | Decide + view record |
| `Op.OutcomeReview` | Review + assumptions/lessons |

### Deferred screens

Evidence library · Profile · Memory browser · Invites · Settings seats · Home inbox OS · Board kanban · Option compare as separate app area (fold into Assessment)

### Removed screens

All `Adv.*` · `Op.Execute` / Commitments · Advisor ScopeBanner product

---

## 8. Critical path and risks

```mermaid
flowchart LR
  M1[M1_Foundation] --> M2[M2_Architect]
  M2 --> M3[M3_Deliberation]
  M3 --> M4[M4_Assessment]
  M4 --> M5[M5_Record_Learn]
```

Active backlog: [docs/backlog/mvp-m1-m5.md](../backlog/mvp-m1-m5.md).

### Risks

1. Reintroducing Workspace OS screens “just for convenience.”
2. Shipping Deliberation without Assessment (reverts to chatbot).
3. Architect Interview becoming static forms (no interview).
4. Scope creep via Evidence/Advisors “small adds.”
5. Platform work (worker split, OpenAPI, files) consuming the 8–12 weeks.

### Estimated build duration

| Phase | Weeks (solo) |
| --- | --- |
| M1 Foundation | 1–2 |
| M2 Architect | 2–3 |
| M3 Deliberation | 2 |
| M4 Assessment | 2 |
| M5 Record & Learn + pilot polish | 1–2 |
| **Total** | **8–11 weeks** (buffer to 12) |

**Success metric:** Completed real decisions through the full spine with Operator judgment that quality improved—not feature count.

---

## Related documents

- [STATUS.md](STATUS.md) — which docs are authoritative for MVP
- [mvp-realignment-review.md](mvp-realignment-review.md) — approved product direction
- [../backlog/mvp-m1-m5.md](../backlog/mvp-m1-m5.md) — sole active backlog

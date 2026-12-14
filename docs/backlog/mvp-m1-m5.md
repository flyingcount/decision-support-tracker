# Decision Council OS — MVP Backlog (M1–M5)

**Status:** Sole active backlog.  
**Authority:** [../architecture/mvp-realignment-review.md](../architecture/mvp-realignment-review.md) · [../architecture/mvp-rebaseline.md](../architecture/mvp-rebaseline.md)  
**Target:** 8–12 weeks solo development.  
**Excluded:** All deferred/removed Workspace OS capabilities (Advisors, Evidence Vault, Commitments/Execute, Profile/Memory OS, kanban Board, self-host hardening epic, supersession product depth).

**Spine:** Decision → Architect Interview → Council Specification → Deliberation Report → Assessment Report → Decision Record → Outcome Review

---

## Dependency overview

```mermaid
flowchart LR
  M1[M1_Foundation] --> M2[M2_Architect]
  M2 --> M3[M3_Deliberation]
  M3 --> M4[M4_Assessment]
  M4 --> M5[M5_Record_Learn]
```

| Module | Weeks (solo) |
| --- | --- |
| M1 Foundation | 1–2 |
| M2 Architect | 2–3 |
| M3 Deliberation | 2 |
| M4 Assessment | 2 |
| M5 Record & Learn + polish | 1–2 |
| **Total** | **8–11** (buffer to 12) |

---

## M1 Foundation

### S1.1 — Operator auth and Decisions

**Story:** As an Operator, I can sign in and create/list Decisions.

**Acceptance criteria:**

- Decision is saved with question/context.
- List shows each Decision and its status.
- Unauthenticated users cannot access Decision routes.

**Dependencies:** None

---

### S1.2 — MVP Postgres migrations

**Story:** As the install, I have Postgres migrations for MVP spine tables only, with DecisionRecord immutability enforced.

**Acceptance criteria:**

- Tables exist for: operators, decisions, council_specifications, assumptions, deliberation_reports, perspectives, assessment_reports, decision_records, outcome_reviews, lessons, outbox_messages.
- Binding fields on `decision_records` are not updatable in place.
- No MVP requirement for advisors, invitations, commitments, or evidence-file tables.

**Dependencies:** None

---

### S1.3 — LLM Port and in-process jobs

**Story:** As the system, I have an LLM Port and an outbox/in-process job runner (stub acceptable).

**Acceptance criteria:**

- A job can run to fake completion end-to-end.
- Domain code does not import a vendor LLM SDK.
- Async execution pattern is ready for deliberation seats.

**Dependencies:** S1.2

---

## M2 Architect

**Implementation status:** Implemented in `apps/web` (interview wizard, specification editor, assumptions, readiness gate).

### S2.1 — Architect Interview

**Story:** As an Operator, I can complete an Architect Interview for a Decision.

**Acceptance criteria:**

- Interview produces a draft CouncilSpecification.
- Decision status moves to `specifying`.
- Flow is guided interview, not only a blank static form dump.

**Dependencies:** S1.1

---

### S2.2 — Council Specification edit

**Story:** As an Operator, I can view and edit the CouncilSpecification (options under test, constraints, success criteria, seat charges).

**Acceptance criteria:**

- Spec persists and reloads correctly.
- Critical empty fields are blocked before deliberation can start.

**Dependencies:** S2.1

---

### S2.3 — Assumptions

**Story:** As an Operator, I can add Assumptions on the Decision/Spec.

**Acceptance criteria:**

- Assumptions are listed with statement and confidence/status.
- Assumptions remain editable until the Decision is `decided`.

**Dependencies:** S2.2

---

## M3 Deliberation

**Implementation status:** Implemented in `apps/web` (start deliberation `202`, frozen snapshot, outbox seat jobs, DeliberationReport UI).

### S3.1 — Start deliberation

**Story:** As an Operator, I can start Deliberation from the current CouncilSpecification (`202` Accepted).

**Acceptance criteria:**

- Input snapshot is frozen from the Spec at start.
- DeliberationReport status progresses `running` → `completed` or `failed`.
- Seat work is idempotent on `(report_id, seat_key)`.

**Dependencies:** S2.2, S1.3

---

### S3.2 — View DeliberationReport

**Story:** As an Operator, I can view the DeliberationReport (per-seat structured perspectives and synthesis if present).

**Acceptance criteria:**

- Structured fields (stance, risks, recommendation, confidence, dissent) are visible.
- LLM/deliberation failure does not block the later DecisionRecord path once Assessment exists (Record still requires AssessmentReport per M5 policy).

**Dependencies:** S3.1

---

## M4 Assessment

**Implementation status:** Implemented in `apps/web` (start assessment `202`, AssessmentReport UI, decide-support CTAs; no DecisionRecord).

### S4.1 — Run assessment

**Story:** As an Operator, I can run Assessment from the CouncilSpecification and DeliberationReport.

**Acceptance criteria:**

- AssessmentReport is stored with tradeoffs/scores and a non-binding recommendation.
- Decision status reflects assessing / ready-to-decide progression consistent with the MVP lifecycle.

**Dependencies:** S3.2

---

### S4.2 — View AssessmentReport (decide support)

**Story:** As an Operator, I can view the AssessmentReport as decide support without auto-deciding.

**Acceptance criteria:**

- No DecisionRecord is created implicitly by Assessment.
- UI CTAs make clear that the Operator decides.

**Dependencies:** S4.1

---

## M5 Record & Learn

**Implementation status:** Implemented in `apps/web` (immutable DecisionRecord, OutcomeReview + Lessons, assumption learning updates; status `decided` → `reviewed`).

### S5.1 — Immutable DecisionRecord

**Story:** As an Operator, I can create an immutable DecisionRecord (chosen options + rationale).

**Acceptance criteria:**

- Status becomes `decided`.
- Record is read-only; rationale cannot be PATCH-updated.
- MVP requires an AssessmentReport before Record (spine honesty).

**Dependencies:** S4.2

---

### S5.2 — Outcome Review, Assumptions, Lessons

**Story:** As an Operator, I can complete an OutcomeReview, update Assumptions, and capture a Lesson.

**Acceptance criteria:**

- Status becomes `reviewed`.
- Assumption confidence/status can be updated.
- Lesson is stored.
- No commitments, tasks, or Execute checklist are introduced.

**Dependencies:** S5.1

---

## Out of backlog (explicit)

Do not pull into M1–M5 without a new product decision:

- Advisors / invitations / guest UI
- Evidence Vault / file uploads
- Commitments / reminders / Execute
- Profile OS / Memory retrieval engine
- Kanban Board
- Experiments
- Supersession UX
- Separate worker deployable / self-host hardening pack
- Full OpenAPI / idempotency program beyond deliberation start needs

# Decision Council OS — Web (M5 Record & Learn)

Modular monolith app for the Decision Quality Platform MVP.

## Scope

### M1 Foundation

- **S1.1** Operator auth + create/list Decisions
- **S1.2** Postgres migrations for MVP spine tables + DecisionRecord immutability
- **S1.3** LLM Port + outbox / in-process job runner (stub)

### M2 Architect

- **S2.1** Guided Architect Interview → draft CouncilSpecification; status `specifying`
- **S2.2** View/edit CouncilSpecification; critical empty fields block deliberation readiness
- **S2.3** Assumptions (statement, confidence, status); statements editable until Decision is `decided`

### M3 Deliberation

- **S3.1** Start deliberation from Spec (`202`); freeze input snapshot; seat jobs via outbox; status `running` → `completed`/`failed`; idempotent `(report_id, seat_key)`
- **S3.2** View DeliberationReport (stance, risks, recommendation, confidence, dissent + synthesis)

### M4 Assessment

- **S4.1** Run Assessment from Spec + DeliberationReport; store tradeoffs/scores/non-binding recommendation; Decision → `assessing` (completed assessment = ready to decide)
- **S4.2** View AssessmentReport as decide support; never auto-creates DecisionRecord; Operator decides

### M5 Record & Learn

- **S5.1** Create immutable DecisionRecord (chosen options + rationale); status → `decided`; requires completed AssessmentReport; rationale not PATCH-updatable
- **S5.2** OutcomeReview + assumption confidence/status updates + Lesson; status → `reviewed`; no commitments/Execute

## Setup, tests and deploy

See the [root README](../../README.md).

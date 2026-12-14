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

## Setup

1. Copy env (already `.env.local` for local Neon):

```bash
DATABASE_URL=...
SESSION_SECRET=...
```

2. Install and run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

3. Verify acceptance checks:

```bash
npm run test:m1
npm run test:m2
npm run test:m3
npm run test:m4
npm run test:m5
```

## Journey routes

| Path | Screen |
| --- | --- |
| `/decisions` | List / create |
| `/decisions/[id]` | Decision + journey shell |
| `/decisions/[id]/interview` | Guided Architect Interview |
| `/decisions/[id]/specification` | Spec edit + Assumptions |
| `/decisions/[id]/deliberation` | Start + DeliberationReport |
| `/decisions/[id]/assessment` | Run + AssessmentReport (decide support) |
| `/decisions/[id]/record` | Create / view immutable DecisionRecord |
| `/decisions/[id]/review` | Outcome Review + Lessons |

## API (M5)

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/v1/decisions/{id}/deliberations` | `202 Accepted`; `?process=0` to skip in-process drain |
| `GET` | `/api/v1/decisions/{id}/deliberations` | Latest report for Decision |
| `GET` | `/api/v1/deliberations/{id}` | Report + perspectives; `?process=1` drains outbox |
| `POST` | `/api/v1/decisions/{id}/assessments` | `202 Accepted`; `?process=0` to skip in-process drain |
| `GET` | `/api/v1/decisions/{id}/assessments` | Latest AssessmentReport for Decision |
| `GET` | `/api/v1/assessments/{id}` | AssessmentReport; `?process=1` drains outbox |
| `POST` | `/api/v1/decisions/{id}/records` | Create immutable DecisionRecord (`201`) |
| `GET` | `/api/v1/decisions/{id}/records` | DecisionRecord for Decision |
| `GET` | `/api/v1/records/{id}` | DecisionRecord by id |
| `PATCH` | `/api/v1/records/{id}` | Always `409` — binding fields immutable |
| `POST` | `/api/v1/decisions/{id}/outcome-reviews` | Complete OutcomeReview (+ optional lesson / assumption updates) |
| `GET` | `/api/v1/decisions/{id}/outcome-reviews` | OutcomeReview for Decision |
| `POST` | `/api/v1/decisions/{id}/lessons` | Capture a Lesson |
| `GET` | `/api/v1/decisions/{id}/lessons` | Lessons for Decision |

## Stack

- Next.js App Router
- Neon Postgres + Drizzle
- Cookie session Operator auth
- Stub LLM Port + `outbox_messages` worker

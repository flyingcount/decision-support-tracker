# Decision Council OS — Web (M3 Deliberation)

Modular monolith app for the Decision Quality Platform MVP.

## Scope

### M1 Foundation

- **S1.1** Operator auth + create/list Decisions
- **S1.2** Postgres migrations for MVP spine tables + DecisionRecord immutability
- **S1.3** LLM Port + outbox / in-process job runner (stub)

### M2 Architect

- **S2.1** Guided Architect Interview → draft CouncilSpecification; status `specifying`
- **S2.2** View/edit CouncilSpecification; critical empty fields block deliberation readiness
- **S2.3** Assumptions (statement, confidence, status); editable until Decision is `decided`

### M3 Deliberation

- **S3.1** Start deliberation from Spec (`202`); freeze input snapshot; seat jobs via outbox; status `running` → `completed`/`failed`; idempotent `(report_id, seat_key)`
- **S3.2** View DeliberationReport (stance, risks, recommendation, confidence, dissent + synthesis)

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
```

## Journey routes

| Path | Screen |
| --- | --- |
| `/decisions` | List / create |
| `/decisions/[id]` | Decision + journey shell |
| `/decisions/[id]/interview` | Guided Architect Interview |
| `/decisions/[id]/specification` | Spec edit + Assumptions |
| `/decisions/[id]/deliberation` | Start + DeliberationReport |

## API (M3)

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/v1/decisions/{id}/deliberations` | `202 Accepted`; `?process=0` to skip in-process drain |
| `GET` | `/api/v1/decisions/{id}/deliberations` | Latest report for Decision |
| `GET` | `/api/v1/deliberations/{id}` | Report + perspectives; `?process=1` drains outbox |

## Stack

- Next.js App Router
- Neon Postgres + Drizzle
- Cookie session Operator auth
- Stub LLM Port + `outbox_messages` worker

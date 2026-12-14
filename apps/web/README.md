# Decision Council OS — Web (M2 Architect)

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
```

## Journey routes

| Path | Screen |
| --- | --- |
| `/decisions` | List / create |
| `/decisions/[id]` | Decision + journey shell |
| `/decisions/[id]/interview` | Guided Architect Interview |
| `/decisions/[id]/specification` | Spec edit + Assumptions |

## Stack

- Next.js App Router
- Neon Postgres + Drizzle
- Cookie session Operator auth
- Stub LLM Port + `outbox_messages` worker

# Decision Council OS — Web (M1 Foundation)

Modular monolith app for the Decision Quality Platform MVP.

## M1 scope

- **S1.1** Operator auth + create/list Decisions
- **S2.2** Postgres migrations for MVP spine tables + DecisionRecord immutability
- **S1.3** LLM Port + outbox / in-process job runner (stub)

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
```

## Stack

- Next.js App Router
- Neon Postgres + Drizzle
- Cookie session Operator auth
- Stub LLM Port + `outbox_messages` worker

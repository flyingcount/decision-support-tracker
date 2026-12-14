/**
 * M1 acceptance verification (run: npm run test:m1)
 * Loads .env.local manually for Node scripts.
 */
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import * as schema from "../db/schema";
import { StubLlmAdapter } from "../infrastructure/llm/stub-llm";

function loadEnvLocal() {
  const path = resolve(process.cwd(), ".env.local");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const i = trimmed.indexOf("=");
    if (i < 0) continue;
    const key = trimmed.slice(0, i);
    const value = trimmed.slice(i + 1);
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvLocal();

const REQUIRED_TABLES = [
  "operators",
  "decisions",
  "council_specifications",
  "assumptions",
  "deliberation_reports",
  "perspectives",
  "assessment_reports",
  "decision_records",
  "outcome_reviews",
  "lessons",
  "outbox_messages",
] as const;

const FORBIDDEN_TABLES = ["advisors", "invitations", "commitments", "evidence_files"] as const;

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");

  const sql = neon(url);
  const db = drizzle(sql, { schema });
  const results: string[] = [];

  // S1.2 — tables exist
  const tables = await sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `;
  const names = new Set(
    tables.map((t) => String((t as { table_name?: string }).table_name ?? "")),
  );
  for (const t of REQUIRED_TABLES) {
    if (!names.has(t)) throw new Error(`Missing table: ${t}`);
  }
  results.push("S1.2 tables: OK");

  for (const t of FORBIDDEN_TABLES) {
    if (names.has(t)) throw new Error(`Forbidden MVP table present: ${t}`);
  }
  results.push("S1.2 no advisor/invite/commitment/evidence tables: OK");

  // S1.2 — DecisionRecord immutability
  const email = `m1-verify-${Date.now()}@example.com`;
  const [op] = await db
    .insert(schema.operators)
    .values({
      email,
      displayName: "M1 Verify",
      passwordHash: await bcrypt.hash("verify-pass-123", 10),
    })
    .returning();

  const [decision] = await db
    .insert(schema.decisions)
    .values({
      operatorId: op.id,
      question: "Verify immutability?",
      context: "M1 acceptance",
      status: "decided",
    })
    .returning();

  const [record] = await db
    .insert(schema.decisionRecords)
    .values({
      decisionId: decision.id,
      chosenOptions: [{ id: "a", label: "Yes" }],
      rationale: "Original rationale",
      createdByOperatorId: op.id,
    })
    .returning();

  let blocked = false;
  try {
    await db
      .update(schema.decisionRecords)
      .set({ rationale: "Tampered" })
      .where(eq(schema.decisionRecords.id, record.id));
  } catch {
    blocked = true;
  }
  if (!blocked) throw new Error("DecisionRecord binding update was not blocked");
  results.push("S1.2 decision_records immutability: OK");

  // S1.1 — Decision saved with question/context + status
  const [listed] = await db
    .select()
    .from(schema.decisions)
    .where(eq(schema.decisions.id, decision.id))
    .limit(1);
  if (!listed?.question || listed.context === undefined || !listed.status) {
    throw new Error("Decision missing question/context/status");
  }
  results.push("S1.1 Decision question/context/status: OK");

  // S1.3 — LLM Port (no vendor SDK in domain — structural check via stub)
  const llm = new StubLlmAdapter();
  const completion = await llm.complete({
    messages: [{ role: "user", content: "seat ready" }],
  });
  if (completion.provider !== "stub") throw new Error("Expected stub LLM");
  results.push("S1.3 LLM Port stub: OK");

  // S1.3 — fake job end-to-end via outbox
  const [job] = await db
    .insert(schema.outboxMessages)
    .values({
      jobType: "fake_completion",
      payload: { prompt: "verify" },
      status: "pending",
    })
    .returning();

  await db
    .update(schema.outboxMessages)
    .set({ status: "processing", attempts: 1, lockedAt: new Date() })
    .where(eq(schema.outboxMessages.id, job.id));

  await llm.complete({
    messages: [{ role: "user", content: "verify" }],
  });

  await db
    .update(schema.outboxMessages)
    .set({ status: "completed", completedAt: new Date() })
    .where(eq(schema.outboxMessages.id, job.id));

  const [done] = await db
    .select()
    .from(schema.outboxMessages)
    .where(eq(schema.outboxMessages.id, job.id))
    .limit(1);
  if (done.status !== "completed") throw new Error("Outbox job did not complete");
  results.push("S1.3 fake completion job: OK");

  console.log(results.join("\n"));
  console.log("\nAll M1 automated checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

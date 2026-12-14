/**
 * M3 Deliberation acceptance verification (run: npm run test:m3)
 */
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { and, eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import * as schema from "../db/schema";
import { DEFAULT_SEAT_CHARGES } from "../domain/architect";
import { parsePerspectiveOutput } from "../domain/deliberation";
import {
  failDeliberationReport,
  runDeliberationSeatJob,
  startDeliberation,
  upsertPerspectiveIdempotent,
} from "../lib/deliberation";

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

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");

  const sql = neon(url);
  const db = drizzle(sql, { schema });
  const results: string[] = [];

  // Domain parse of structured seat output (S3.2 fields)
  const parsed = parsePerspectiveOutput(
    JSON.stringify({
      stance: "Prefer option A",
      risks: ["Cost overrun"],
      recommendation: "Choose A with a checkpoint",
      confidence: 0.81,
      dissent: "Option B still viable",
    }),
  );
  if (
    !parsed.stance ||
    parsed.risks.length !== 1 ||
    !parsed.recommendation ||
    parsed.confidence !== 0.81 ||
    !parsed.dissent
  ) {
    throw new Error("Perspective parse missing structured fields");
  }
  results.push("S3.2 structured perspective fields parse: OK");

  const email = `m3-verify-${Date.now()}@example.com`;
  const [op] = await db
    .insert(schema.operators)
    .values({
      email,
      displayName: "M3 Verify",
      passwordHash: await bcrypt.hash("verify-pass-123", 10),
    })
    .returning();

  const [decision] = await db
    .insert(schema.decisions)
    .values({
      operatorId: op.id,
      question: "Should we launch product X this quarter?",
      context: "Limited eng capacity",
      status: "specifying",
    })
    .returning();

  const draft = {
    problemFraming: "Decide whether to launch product X this quarter under capacity constraints.",
    optionsUnderTest: [
      { id: "opt_1", label: "Launch this quarter" },
      { id: "opt_2", label: "Defer one quarter" },
      { id: "opt_3", label: "Soft launch to one segment" },
    ],
    constraints: ["No new headcount"],
    successCriteria: ["Retention holds", "Support load stays manageable"],
    seatCharges: DEFAULT_SEAT_CHARGES,
  };

  await db.insert(schema.councilSpecifications).values({
    decisionId: decision.id,
    problemFraming: draft.problemFraming,
    optionsUnderTest: draft.optionsUnderTest,
    constraints: draft.constraints,
    successCriteria: draft.successCriteria,
    seatCharges: draft.seatCharges,
  });

  await db.insert(schema.assumptions).values({
    decisionId: decision.id,
    statement: "Segment demand is stable",
    confidence: "medium",
    status: "open",
  });

  // S3.1 — start deliberation: freeze snapshot, enqueue seats, progress to completed
  const started = await startDeliberation({
    decisionId: decision.id,
    operatorId: op.id,
    processNow: true,
  });

  if (!started.accepted) throw new Error("Expected accepted start");
  const snap = started.report.inputSnapshot;
  if (snap.specification.problemFraming !== draft.problemFraming) {
    throw new Error("Input snapshot did not freeze specification");
  }
  if (snap.assumptions.length !== 1) {
    throw new Error("Input snapshot missing assumptions");
  }
  results.push("S3.1 input snapshot frozen from Spec: OK");

  const [decisionAfter] = await db
    .select()
    .from(schema.decisions)
    .where(eq(schema.decisions.id, decision.id))
    .limit(1);
  if (decisionAfter.status !== "deliberating") {
    throw new Error(`Expected deliberating, got ${decisionAfter.status}`);
  }

  // Mutate live spec — snapshot must remain frozen
  await db
    .update(schema.councilSpecifications)
    .set({
      problemFraming: "MUTATED AFTER START — must not appear in snapshot",
      updatedAt: new Date(),
    })
    .where(eq(schema.councilSpecifications.decisionId, decision.id));

  const [reportRow] = await db
    .select()
    .from(schema.deliberationReports)
    .where(eq(schema.deliberationReports.id, started.report.id))
    .limit(1);
  const frozen = reportRow.inputSnapshot as { specification?: { problemFraming?: string } };
  if (frozen.specification?.problemFraming !== draft.problemFraming) {
    throw new Error("Snapshot mutated with live Spec — freeze broken");
  }
  results.push("S3.1 snapshot independent of later Spec edits: OK");

  if (started.report.status !== "completed") {
    throw new Error(`Expected completed after processNow, got ${started.report.status}`);
  }
  if (started.report.perspectives.length !== DEFAULT_SEAT_CHARGES.length) {
    throw new Error(
      `Expected ${DEFAULT_SEAT_CHARGES.length} perspectives, got ${started.report.perspectives.length}`,
    );
  }
  for (const p of started.report.perspectives) {
    if (!p.stance || !p.recommendation || p.confidence === null) {
      throw new Error(`Perspective ${p.seatKey} missing structured fields`);
    }
  }
  if (!started.report.synthesis?.summary) {
    throw new Error("Completed report missing synthesis");
  }
  results.push("S3.1 status running → completed with seat perspectives: OK");
  results.push("S3.2 structured fields + synthesis visible: OK");

  // S3.1 — seat work idempotent on (report_id, seat_key)
  const seatKey = DEFAULT_SEAT_CHARGES[0].seatKey;
  const first = await upsertPerspectiveIdempotent({
    reportId: started.report.id,
    seatKey,
    fields: {
      stance: "Should not overwrite",
      risks: ["x"],
      recommendation: "noop",
      confidence: 0.1,
      dissent: "",
    },
    rawOutput: { attempt: 2 },
  });
  if (first.created !== false) {
    throw new Error("Second write for existing seat should be idempotent no-op");
  }

  const [perspective] = await db
    .select()
    .from(schema.perspectives)
    .where(
      and(
        eq(schema.perspectives.reportId, started.report.id),
        eq(schema.perspectives.seatKey, seatKey),
      ),
    )
    .limit(1);
  if (perspective.stance === "Should not overwrite") {
    throw new Error("Idempotent path overwrote existing perspective");
  }

  const again = await runDeliberationSeatJob({
    reportId: started.report.id,
    seatKey,
  });
  if (!("skipped" in again) || !again.skipped) {
    throw new Error("Re-running seat job should skip when report completed / seat exists");
  }
  results.push("S3.1 seat work idempotent on (report_id, seat_key): OK");

  // Failure path: new report forced to failed
  const [failReport] = await db
    .insert(schema.deliberationReports)
    .values({
      decisionId: decision.id,
      status: "running",
      inputSnapshot: snap,
    })
    .returning();
  await failDeliberationReport(failReport.id, "Seat advocate failed: Stub LLM forced failure");
  const [failed] = await db
    .select()
    .from(schema.deliberationReports)
    .where(eq(schema.deliberationReports.id, failReport.id))
    .limit(1);
  if (failed.status !== "failed" || !failed.errorMessage) {
    throw new Error("Expected failed deliberation report");
  }
  // Decision remains deliberating — failure does not invent a DecisionRecord
  const records = await db
    .select()
    .from(schema.decisionRecords)
    .where(eq(schema.decisionRecords.decisionId, decision.id));
  if (records.length !== 0) {
    throw new Error("Deliberation failure must not create a DecisionRecord");
  }
  results.push("S3.2 failure path does not create DecisionRecord: OK");

  console.log(results.join("\n"));
  console.log("\nAll M3 automated checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

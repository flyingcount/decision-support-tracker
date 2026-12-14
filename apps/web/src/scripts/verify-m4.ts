/**
 * M4 Assessment acceptance verification (run: npm run test:m4)
 */
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import * as schema from "../db/schema";
import { DEFAULT_SEAT_CHARGES } from "../domain/architect";
import { isReadyToDecide, parseAssessmentOutput } from "../domain/assessment";
import {
  failAssessmentReport,
  startAssessment,
} from "../lib/assessment";
import { startDeliberation } from "../lib/deliberation";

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

  // Domain parse of AssessmentReport fields (S4.1)
  const parsed = parseAssessmentOutput(
    JSON.stringify({
      tradeoffs: [
        {
          title: "Speed vs quality",
          description: "Faster path risks support load",
          favors: "Defer one quarter",
        },
      ],
      scores: {
        summary: "Soft launch scores highest on constraint safety",
        options: [
          {
            optionId: "opt_1",
            optionLabel: "Launch this quarter",
            overall: 0.62,
            criteria: [{ criterion: "Retention", score: 0.55 }],
          },
          {
            optionId: "opt_3",
            optionLabel: "Soft launch",
            overall: 0.78,
            criteria: [{ criterion: "Retention", score: 0.8 }],
          },
        ],
      },
      recommendation: "Prefer soft launch — Operator decides",
      confidence: 0.71,
    }),
  );
  if (
    parsed.tradeoffs.length !== 1 ||
    parsed.scores.options.length !== 2 ||
    !parsed.recommendation ||
    parsed.confidence !== 0.71
  ) {
    throw new Error("Assessment parse missing tradeoffs/scores/recommendation");
  }
  results.push("S4.1 AssessmentReport fields parse: OK");

  if (
    !isReadyToDecide({ decisionStatus: "assessing", assessmentStatus: "completed" }) ||
    isReadyToDecide({ decisionStatus: "assessing", assessmentStatus: "running" }) ||
    isReadyToDecide({ decisionStatus: "deliberating", assessmentStatus: "completed" })
  ) {
    throw new Error("ready-to-decide derivation incorrect");
  }
  results.push("S4.1 assessing → ready-to-decide derivation: OK");

  const email = `m4-verify-${Date.now()}@example.com`;
  const [op] = await db
    .insert(schema.operators)
    .values({
      email,
      displayName: "M4 Verify",
      passwordHash: await bcrypt.hash("verify-pass-123", 10),
    })
    .returning();

  const [decision] = await db
    .insert(schema.decisions)
    .values({
      operatorId: op.id,
      question: "Should we soft-launch before full launch?",
      context: "Support capacity is thin",
      status: "specifying",
    })
    .returning();

  const draft = {
    problemFraming: "Choose launch pacing under support constraints.",
    optionsUnderTest: [
      { id: "opt_1", label: "Full launch this quarter" },
      { id: "opt_2", label: "Defer one quarter" },
      { id: "opt_3", label: "Soft launch to one segment" },
    ],
    constraints: ["No new headcount"],
    successCriteria: ["Support load stays manageable", "Retention holds"],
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

  const deliberation = await startDeliberation({
    decisionId: decision.id,
    operatorId: op.id,
    processNow: true,
  });
  if (deliberation.report.status !== "completed") {
    throw new Error(`Expected completed deliberation, got ${deliberation.report.status}`);
  }

  // S4.1 — run assessment from Spec + DeliberationReport
  const started = await startAssessment({
    decisionId: decision.id,
    operatorId: op.id,
    processNow: true,
  });

  if (!started.accepted) throw new Error("Expected accepted assessment start");
  if (started.decisionStatus !== "assessing") {
    throw new Error(`Expected assessing, got ${started.decisionStatus}`);
  }

  const [decisionAfter] = await db
    .select()
    .from(schema.decisions)
    .where(eq(schema.decisions.id, decision.id))
    .limit(1);
  if (decisionAfter.status !== "assessing") {
    throw new Error(`Decision status expected assessing, got ${decisionAfter.status}`);
  }
  results.push("S4.1 Decision status → assessing: OK");

  if (started.report.status !== "completed") {
    throw new Error(`Expected completed assessment, got ${started.report.status}`);
  }
  if (!started.report.recommendation) {
    throw new Error("Completed assessment missing recommendation");
  }
  if (started.report.tradeoffs.length === 0) {
    throw new Error("Completed assessment missing tradeoffs");
  }
  if (started.report.scores.options.length === 0) {
    throw new Error("Completed assessment missing scores");
  }
  if (started.report.deliberationReportId !== deliberation.report.id) {
    throw new Error("Assessment not linked to DeliberationReport");
  }
  if (!started.report.readyToDecide) {
    throw new Error("Completed assessment should be readyToDecide while assessing");
  }
  results.push("S4.1 AssessmentReport stored with tradeoffs/scores/recommendation: OK");
  results.push("S4.1 ready-to-decide after completed assessment: OK");

  // S4.2 — Assessment must not create DecisionRecord
  const records = await db
    .select()
    .from(schema.decisionRecords)
    .where(eq(schema.decisionRecords.decisionId, decision.id));
  if (records.length !== 0) {
    throw new Error("Assessment must not create a DecisionRecord");
  }
  results.push("S4.2 no DecisionRecord created by Assessment: OK");

  // Failure path still does not create Record
  const [failReport] = await db
    .insert(schema.assessmentReports)
    .values({
      decisionId: decision.id,
      deliberationReportId: deliberation.report.id,
      status: "running",
    })
    .returning();
  await failAssessmentReport(failReport.id, "Stub LLM forced assessment failure");
  const [failed] = await db
    .select()
    .from(schema.assessmentReports)
    .where(eq(schema.assessmentReports.id, failReport.id))
    .limit(1);
  if (failed.status !== "failed") {
    throw new Error("Expected failed assessment report");
  }
  const recordsAfterFail = await db
    .select()
    .from(schema.decisionRecords)
    .where(eq(schema.decisionRecords.decisionId, decision.id));
  if (recordsAfterFail.length !== 0) {
    throw new Error("Failed assessment must not create a DecisionRecord");
  }
  results.push("S4.2 failure path does not create DecisionRecord: OK");

  console.log(results.join("\n"));
  console.log("\nAll M4 automated checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

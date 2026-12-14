/**
 * M5 Record & Learn acceptance verification (run: npm run test:m5)
 */
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import * as schema from "../db/schema";
import { DEFAULT_SEAT_CHARGES } from "../domain/architect";
import {
  canUpdateAssumptionLearningFields,
  canEditAssumptions,
} from "../domain/architect";
import { canCompleteOutcomeReview } from "../domain/learning";
import {
  canCreateDecisionRecord,
  parseDecisionRecordInput,
} from "../domain/record";
import { startAssessment } from "../lib/assessment";
import { startDeliberation } from "../lib/deliberation";
import { completeOutcomeReview } from "../lib/learning";
import {
  createDecisionRecord,
  refuseDecisionRecordUpdate,
} from "../lib/record";
import { updateAssumption } from "../lib/architect";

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

  // Domain gates
  const parsed = parseDecisionRecordInput({
    chosenOptions: [{ id: "opt_3", label: "Soft launch" }],
    rationale: "Support capacity favors a staged rollout.",
    dissent: "Advocate preferred full launch.",
  });
  if (parsed.chosenOptions.length !== 1 || !parsed.rationale) {
    throw new Error("DecisionRecord input parse failed");
  }
  results.push("S5.1 DecisionRecord input parse: OK");

  if (
    !canCreateDecisionRecord({
      decisionStatus: "assessing",
      assessmentStatus: "completed",
    }) ||
    canCreateDecisionRecord({
      decisionStatus: "assessing",
      assessmentStatus: "running",
    }) ||
    canCreateDecisionRecord({
      decisionStatus: "deliberating",
      assessmentStatus: "completed",
    })
  ) {
    throw new Error("canCreateDecisionRecord gate incorrect");
  }
  results.push("S5.1 AssessmentReport required before Record: OK");

  if (!canCompleteOutcomeReview("decided") || canCompleteOutcomeReview("assessing")) {
    throw new Error("canCompleteOutcomeReview gate incorrect");
  }
  if (
    canEditAssumptions("decided") !== false ||
    canUpdateAssumptionLearningFields("decided") !== true ||
    canUpdateAssumptionLearningFields("reviewed") !== false
  ) {
    throw new Error("Assumption learning edit gates incorrect");
  }
  results.push("S5.2 OutcomeReview + assumption learning gates: OK");

  let refused = false;
  try {
    refuseDecisionRecordUpdate();
  } catch {
    refused = true;
  }
  if (!refused) throw new Error("refuseDecisionRecordUpdate should throw");
  results.push("S5.1 Record update refused in application layer: OK");

  const email = `m5-verify-${Date.now()}@example.com`;
  const [op] = await db
    .insert(schema.operators)
    .values({
      email,
      displayName: "M5 Verify",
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

  const [assumption] = await db
    .insert(schema.assumptions)
    .values({
      decisionId: decision.id,
      statement: "Soft launch segment is representative",
      confidence: "medium",
      status: "open",
    })
    .returning();

  const deliberation = await startDeliberation({
    decisionId: decision.id,
    operatorId: op.id,
    processNow: true,
  });
  if (deliberation.report.status !== "completed") {
    throw new Error(`Expected completed deliberation, got ${deliberation.report.status}`);
  }

  const assessment = await startAssessment({
    decisionId: decision.id,
    operatorId: op.id,
    processNow: true,
  });
  if (assessment.report.status !== "completed") {
    throw new Error(`Expected completed assessment, got ${assessment.report.status}`);
  }

  // Record without assessment should fail — already have one; try from wrong status first
  // by creating a sibling decision without assessment
  const [bare] = await db
    .insert(schema.decisions)
    .values({
      operatorId: op.id,
      question: "Bare decision without assessment",
      context: "",
      status: "assessing",
    })
    .returning();

  let blockedWithoutAssessment = false;
  try {
    await createDecisionRecord({
      decisionId: bare.id,
      operatorId: op.id,
      body: {
        chosenOptions: [{ id: "x", label: "X" }],
        rationale: "Should fail",
      },
    });
  } catch (error) {
    blockedWithoutAssessment =
      error instanceof Error && error.message.includes("AssessmentReport");
  }
  if (!blockedWithoutAssessment) {
    throw new Error("Expected Record blocked without AssessmentReport");
  }
  results.push("S5.1 Record blocked without AssessmentReport: OK");

  // S5.1 — create immutable DecisionRecord
  const created = await createDecisionRecord({
    decisionId: decision.id,
    operatorId: op.id,
    body: {
      chosenOptions: [{ id: "opt_3", label: "Soft launch to one segment" }],
      rationale: "Assessment favored soft launch under support constraints.",
      dissent: "Advocate preferred full launch this quarter.",
    },
  });

  if (created.decisionStatus !== "decided") {
    throw new Error(`Expected decided, got ${created.decisionStatus}`);
  }
  const [decisionAfter] = await db
    .select()
    .from(schema.decisions)
    .where(eq(schema.decisions.id, decision.id))
    .limit(1);
  if (decisionAfter.status !== "decided") {
    throw new Error(`Decision status expected decided, got ${decisionAfter.status}`);
  }
  if (!created.record.immutable || created.record.chosenOptions.length !== 1) {
    throw new Error("DecisionRecord missing chosen options / immutable flag");
  }
  results.push("S5.1 Decision status → decided + record stored: OK");

  // DB immutability trigger — rationale cannot be PATCH-updated
  let dbBlocked = false;
  try {
    await sql`
      UPDATE decision_records
      SET rationale = 'tampered'
      WHERE id = ${created.record.id}
    `;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    dbBlocked = message.toLowerCase().includes("immutable");
  }
  if (!dbBlocked) {
    throw new Error("Expected DB trigger to block rationale update");
  }
  const [unchanged] = await db
    .select()
    .from(schema.decisionRecords)
    .where(eq(schema.decisionRecords.id, created.record.id))
    .limit(1);
  if (unchanged.rationale.includes("tampered")) {
    throw new Error("Rationale was updated despite immutability trigger");
  }
  results.push("S5.1 rationale cannot be updated (DB immutability): OK");

  // Duplicate record rejected
  let duplicateBlocked = false;
  try {
    await createDecisionRecord({
      decisionId: decision.id,
      operatorId: op.id,
      body: {
        chosenOptions: [{ id: "opt_1", label: "Full launch" }],
        rationale: "Second record should fail",
      },
    });
  } catch (error) {
    duplicateBlocked =
      error instanceof Error && error.message.toLowerCase().includes("already");
  }
  if (!duplicateBlocked) throw new Error("Expected duplicate DecisionRecord to fail");
  results.push("S5.1 duplicate DecisionRecord rejected: OK");

  // S5.2 — assumption confidence/status while decided
  await updateAssumption({
    assumptionId: assumption.id,
    operatorId: op.id,
    confidence: "high",
    status: "validated",
  });
  const [assumptionAfter] = await db
    .select()
    .from(schema.assumptions)
    .where(eq(schema.assumptions.id, assumption.id))
    .limit(1);
  if (assumptionAfter.confidence !== "high" || assumptionAfter.status !== "validated") {
    throw new Error("Assumption learning update while decided failed");
  }
  results.push("S5.2 assumption confidence/status updatable while decided: OK");

  let statementLocked = false;
  try {
    await updateAssumption({
      assumptionId: assumption.id,
      operatorId: op.id,
      statement: "Should not rewrite statement after decided",
    });
  } catch (error) {
    statementLocked =
      error instanceof Error && error.message.toLowerCase().includes("locked");
  }
  if (!statementLocked) {
    throw new Error("Expected assumption statement locked after decided");
  }
  results.push("S5.2 assumption statement remains locked after decided: OK");

  // S5.2 — Outcome Review + Lesson → reviewed
  const review = await completeOutcomeReview({
    decisionId: decision.id,
    operatorId: op.id,
    body: {
      verdict: "Soft launch met support criteria; retention held.",
      notes: "Segment was slightly more engaged than expected.",
      lesson: "Stage launches when support headcount is fixed.",
      assumptionUpdates: [
        {
          assumptionId: assumption.id,
          confidence: "high",
          status: "validated",
        },
      ],
    },
  });

  if (review.decisionStatus !== "reviewed") {
    throw new Error(`Expected reviewed, got ${review.decisionStatus}`);
  }
  if (!review.lesson?.body.includes("Stage launches")) {
    throw new Error("Lesson not stored with OutcomeReview");
  }

  const [decisionReviewed] = await db
    .select()
    .from(schema.decisions)
    .where(eq(schema.decisions.id, decision.id))
    .limit(1);
  if (decisionReviewed.status !== "reviewed") {
    throw new Error(`Decision status expected reviewed, got ${decisionReviewed.status}`);
  }

  const storedLessons = await db
    .select()
    .from(schema.lessons)
    .where(eq(schema.lessons.decisionId, decision.id));
  if (storedLessons.length !== 1) {
    throw new Error("Expected exactly one lesson");
  }
  results.push("S5.2 OutcomeReview + Lesson; status → reviewed: OK");

  // No commitments / execute tables touched — spine tables only already verified by schema

  console.log(results.join("\n"));
  console.log("\nAll M5 automated checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

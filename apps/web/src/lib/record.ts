import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { assessmentReports, assumptions, decisionRecords, decisions } from "@/db/schema";
import {
  canCreateDecisionRecord,
  normalizeChosenOptions,
  normalizeKeyAssumptions,
  parseDecisionRecordInput,
  type ChosenOption,
  type DecisionRecordBody,
  type DecisionRecordInput,
  type KeyAssumption,
} from "@/domain/record";
import { getLatestAssessmentForDecision } from "@/lib/assessment";
import { getDecisionForOperator } from "@/lib/decisions";

export type DecisionRecordView = {
  id: string;
  decisionId: string;
  chosenOptions: ChosenOption[];
  rationale: string;
  dissent: string | null;
  createdByOperatorId: string;
  createdAt: Date;
  /** Calibration (null on records created before migration 0002). */
  expectedOutcome: string | null;
  confidencePct: number | null;
  preMortem: string | null;
  keyAssumptions: KeyAssumption[];
  reviewDueAt: string | null;
  /** Binding fields cannot be updated — exposed for UI honesty. */
  immutable: true;
};

function mapRecord(row: typeof decisionRecords.$inferSelect): DecisionRecordView {
  return {
    id: row.id,
    decisionId: row.decisionId,
    chosenOptions: normalizeChosenOptions(row.chosenOptions),
    rationale: row.rationale,
    dissent: row.dissent,
    createdByOperatorId: row.createdByOperatorId,
    createdAt: row.createdAt,
    expectedOutcome: row.expectedOutcome,
    confidencePct: row.confidencePct,
    preMortem: row.preMortem,
    keyAssumptions: normalizeKeyAssumptions(row.keyAssumptions),
    reviewDueAt: row.reviewDueAt,
    immutable: true,
  };
}

export async function getDecisionRecordForOperator(
  decisionId: string,
  operatorId: string,
): Promise<DecisionRecordView | null> {
  const decision = await getDecisionForOperator(decisionId, operatorId);
  if (!decision) return null;

  const db = getDb();
  const [row] = await db
    .select()
    .from(decisionRecords)
    .where(eq(decisionRecords.decisionId, decisionId))
    .limit(1);

  return row ? mapRecord(row) : null;
}

export async function getDecisionRecordByIdForOperator(
  recordId: string,
  operatorId: string,
): Promise<DecisionRecordView | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(decisionRecords)
    .where(eq(decisionRecords.id, recordId))
    .limit(1);
  if (!row) return null;

  const decision = await getDecisionForOperator(row.decisionId, operatorId);
  if (!decision) return null;

  return mapRecord(row);
}

export async function createDecisionRecord(input: {
  decisionId: string;
  operatorId: string;
  body: DecisionRecordBody;
}): Promise<{
  record: DecisionRecordView;
  decisionStatus: "decided";
}> {
  const decision = await getDecisionForOperator(input.decisionId, input.operatorId);
  if (!decision) throw new Error("Decision not found");

  const db = getDb();
  const [existing] = await db
    .select({ id: decisionRecords.id })
    .from(decisionRecords)
    .where(eq(decisionRecords.decisionId, input.decisionId))
    .limit(1);
  if (existing) {
    throw new Error("DecisionRecord already exists for this Decision");
  }

  const assessment = await getLatestAssessmentForDecision(
    input.decisionId,
    input.operatorId,
  );

  if (
    !canCreateDecisionRecord({
      decisionStatus: decision.status,
      assessmentStatus: assessment?.status,
    })
  ) {
    if (!assessment || assessment.status !== "completed") {
      throw new Error("Completed AssessmentReport is required before DecisionRecord");
    }
    throw new Error(`Cannot create DecisionRecord from status ${decision.status}`);
  }

  const parsed: DecisionRecordInput = parseDecisionRecordInput(input.body);

  // Ensure a completed assessment still exists at write time (spine honesty).
  const [completedAssessment] = await db
    .select({ id: assessmentReports.id })
    .from(assessmentReports)
    .where(
      and(
        eq(assessmentReports.decisionId, input.decisionId),
        eq(assessmentReports.status, "completed"),
      ),
    )
    .limit(1);
  if (!completedAssessment) {
    throw new Error("Completed AssessmentReport is required before DecisionRecord");
  }

  // Freeze the assumptions as they stand at decision time.
  const assumptionRows = await db
    .select({
      statement: assumptions.statement,
      confidence: assumptions.confidence,
      status: assumptions.status,
    })
    .from(assumptions)
    .where(eq(assumptions.decisionId, input.decisionId))
    .orderBy(asc(assumptions.createdAt));
  const keyAssumptions: KeyAssumption[] = normalizeKeyAssumptions(assumptionRows);

  let row: typeof decisionRecords.$inferSelect;
  try {
    const [inserted] = await db
      .insert(decisionRecords)
      .values({
        decisionId: input.decisionId,
        chosenOptions: parsed.chosenOptions,
        rationale: parsed.rationale,
        dissent: parsed.dissent ?? null,
        createdByOperatorId: input.operatorId,
        expectedOutcome: parsed.expectedOutcome,
        confidencePct: parsed.confidencePct,
        preMortem: parsed.preMortem ?? null,
        keyAssumptions,
        reviewDueAt: parsed.reviewDueAt,
      })
      .returning();
    row = inserted;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("unique") || message.includes("23505")) {
      throw new Error("DecisionRecord already exists for this Decision");
    }
    throw error;
  }

  await db
    .update(decisions)
    .set({ status: "decided", updatedAt: new Date() })
    .where(
      and(eq(decisions.id, input.decisionId), eq(decisions.operatorId, input.operatorId)),
    );

  return {
    record: mapRecord(row),
    decisionStatus: "decided",
  };
}

/** Intentionally unsupported — DecisionRecord binding fields are immutable. */
export function refuseDecisionRecordUpdate(): never {
  throw new Error("DecisionRecord is immutable; rationale and chosen options cannot be updated");
}

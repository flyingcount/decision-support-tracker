import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { assumptions, councilSpecifications, decisions } from "@/db/schema";
import {
  type AssumptionConfidence,
  type AssumptionStatus,
  type CouncilSpecDraft,
  type SpecOption,
  type SeatCharge,
  assessSpecReadiness,
  normalizeCriterionWeights,
  canEditAssumptions,
  canEditSpecification,
  canUpdateAssumptionLearningFields,
  emptySpecDraft,
} from "@/domain/architect";
import { getDecisionForOperator } from "@/lib/decisions";

function asOptions(value: unknown): SpecOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (typeof item === "string") {
        return { id: `opt_${index + 1}`, label: item };
      }
      if (item && typeof item === "object" && "label" in item) {
        const row = item as { id?: string; label?: string; notes?: string };
        return {
          id: row.id ?? `opt_${index + 1}`,
          label: String(row.label ?? ""),
          notes: row.notes ? String(row.notes) : undefined,
        };
      }
      return null;
    })
    .filter((o): o is SpecOption => Boolean(o && o.label));
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v)).filter((s) => s.trim());
}

function asSeatCharges(value: unknown): SeatCharge[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as { seatKey?: string; label?: string; charge?: string };
      if (!row.seatKey || !row.charge) return null;
      return {
        seatKey: String(row.seatKey),
        label: String(row.label ?? row.seatKey),
        charge: String(row.charge),
      };
    })
    .filter((s): s is SeatCharge => Boolean(s));
}

export function rowToDraft(row: {
  problemFraming: string;
  optionsUnderTest: unknown;
  constraints: unknown;
  successCriteria: unknown;
  criterionWeights?: unknown;
  seatCharges: unknown;
}): CouncilSpecDraft {
  const successCriteria = asStringArray(row.successCriteria);
  return {
    problemFraming: row.problemFraming ?? "",
    optionsUnderTest: asOptions(row.optionsUnderTest),
    constraints: asStringArray(row.constraints),
    successCriteria,
    criterionWeights: normalizeCriterionWeights(successCriteria, row.criterionWeights),
    seatCharges: asSeatCharges(row.seatCharges),
  };
}

export async function getSpecificationForOperator(decisionId: string, operatorId: string) {
  const decision = await getDecisionForOperator(decisionId, operatorId);
  if (!decision) return null;

  const db = getDb();
  const [spec] = await db
    .select()
    .from(councilSpecifications)
    .where(eq(councilSpecifications.decisionId, decisionId))
    .limit(1);

  return {
    decision,
    specification: spec ?? null,
    draft: spec ? rowToDraft(spec) : emptySpecDraft(),
    readiness: spec ? assessSpecReadiness(rowToDraft(spec)) : assessSpecReadiness(emptySpecDraft()),
    editable: canEditSpecification(decision.status),
  };
}

export async function completeArchitectInterview(input: {
  decisionId: string;
  operatorId: string;
  draft: CouncilSpecDraft;
}) {
  const decision = await getDecisionForOperator(input.decisionId, input.operatorId);
  if (!decision) throw new Error("Decision not found");
  if (!canEditSpecification(decision.status)) {
    throw new Error("Specification is locked for this Decision status");
  }

  const db = getDb();
  const existing = await db
    .select({ id: councilSpecifications.id })
    .from(councilSpecifications)
    .where(eq(councilSpecifications.decisionId, input.decisionId))
    .limit(1);

  const values = {
    problemFraming: input.draft.problemFraming.trim(),
    optionsUnderTest: input.draft.optionsUnderTest,
    constraints: input.draft.constraints,
    successCriteria: input.draft.successCriteria,
    criterionWeights: normalizeCriterionWeights(
      input.draft.successCriteria,
      input.draft.criterionWeights,
    ),
    seatCharges: input.draft.seatCharges,
    updatedAt: new Date(),
  };

  let specification;
  if (existing[0]) {
    const [updated] = await db
      .update(councilSpecifications)
      .set(values)
      .where(eq(councilSpecifications.id, existing[0].id))
      .returning();
    specification = updated;
  } else {
    const [created] = await db
      .insert(councilSpecifications)
      .values({
        decisionId: input.decisionId,
        ...values,
      })
      .returning();
    specification = created;
  }

  if (decision.status === "draft") {
    await db
      .update(decisions)
      .set({ status: "specifying", updatedAt: new Date() })
      .where(and(eq(decisions.id, input.decisionId), eq(decisions.operatorId, input.operatorId)));
  }

  return {
    specification,
    draft: rowToDraft(specification),
    status: decision.status === "draft" ? "specifying" : decision.status,
  };
}

export async function updateSpecification(input: {
  decisionId: string;
  operatorId: string;
  draft: CouncilSpecDraft;
}) {
  return completeArchitectInterview(input);
}

export async function listAssumptionsForOperator(decisionId: string, operatorId: string) {
  const decision = await getDecisionForOperator(decisionId, operatorId);
  if (!decision) return null;

  const db = getDb();
  const rows = await db
    .select()
    .from(assumptions)
    .where(eq(assumptions.decisionId, decisionId))
    .orderBy(asc(assumptions.createdAt));

  return {
    decision,
    assumptions: rows,
    editable: canEditAssumptions(decision.status),
    learningEditable: canUpdateAssumptionLearningFields(decision.status),
  };
}

export async function createAssumption(input: {
  decisionId: string;
  operatorId: string;
  statement: string;
  confidence?: AssumptionConfidence;
  status?: AssumptionStatus;
}) {
  const decision = await getDecisionForOperator(input.decisionId, input.operatorId);
  if (!decision) throw new Error("Decision not found");
  if (!canEditAssumptions(decision.status)) {
    throw new Error("Assumptions are locked after the Decision is decided");
  }

  const statement = input.statement.trim();
  if (!statement) throw new Error("Assumption statement is required");

  const db = getDb();
  const [row] = await db
    .insert(assumptions)
    .values({
      decisionId: input.decisionId,
      statement,
      confidence: input.confidence ?? "medium",
      status: input.status ?? "open",
    })
    .returning();
  return row;
}

export async function updateAssumption(input: {
  assumptionId: string;
  operatorId: string;
  statement?: string;
  confidence?: AssumptionConfidence;
  status?: AssumptionStatus;
}) {
  const db = getDb();
  const [existing] = await db
    .select({
      id: assumptions.id,
      decisionId: assumptions.decisionId,
    })
    .from(assumptions)
    .where(eq(assumptions.id, input.assumptionId))
    .limit(1);

  if (!existing) throw new Error("Assumption not found");

  const decision = await getDecisionForOperator(existing.decisionId, input.operatorId);
  if (!decision) throw new Error("Decision not found");

  const patchingStatement = input.statement !== undefined;
  const patchingLearning =
    input.confidence !== undefined || input.status !== undefined;

  if (patchingStatement && !canEditAssumptions(decision.status)) {
    throw new Error("Assumption statements are locked after the Decision is decided");
  }
  if (patchingLearning && !canUpdateAssumptionLearningFields(decision.status)) {
    throw new Error("Assumptions are locked after the Decision is reviewed");
  }
  if (!canEditAssumptions(decision.status) && !patchingLearning) {
    throw new Error("Assumptions are locked after the Decision is decided");
  }

  const patch: {
    statement?: string;
    confidence?: AssumptionConfidence;
    status?: AssumptionStatus;
    updatedAt: Date;
  } = { updatedAt: new Date() };

  if (input.statement !== undefined) {
    const statement = input.statement.trim();
    if (!statement) throw new Error("Assumption statement is required");
    patch.statement = statement;
  }
  if (input.confidence) patch.confidence = input.confidence;
  if (input.status) patch.status = input.status;

  const [row] = await db
    .update(assumptions)
    .set(patch)
    .where(eq(assumptions.id, input.assumptionId))
    .returning();
  return row;
}

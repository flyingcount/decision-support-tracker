/** DecisionRecord domain types and pure helpers (no DB / framework imports). */

import { parseIsoDate, todayIso } from "@/domain/review-schedule";

export type ChosenOption = {
  id: string;
  label: string;
  notes?: string;
};

/** Assumption as it stood when the decision was recorded (frozen into the record). */
export type KeyAssumption = {
  statement: string;
  confidence: string;
  status: string;
};

export type DecisionRecordInput = {
  chosenOptions: ChosenOption[];
  rationale: string;
  dissent?: string;
  /** What the operator predicts will happen (calibration). */
  expectedOutcome: string;
  /** Operator confidence that the expected outcome happens, 0–100. */
  confidencePct: number;
  /** "If this fails, why?" */
  preMortem?: string;
  /** YYYY-MM-DD date to review the outcome. */
  reviewDueAt: string;
};

export function normalizeChosenOptions(value: unknown): ChosenOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (typeof item === "string") {
        const label = item.trim();
        if (!label) return null;
        return { id: `opt_${index + 1}`, label };
      }
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const label = String(row.label ?? row.optionLabel ?? "").trim();
      if (!label) return null;
      const notes = String(row.notes ?? "").trim();
      return {
        id: String(row.id ?? row.optionId ?? `opt_${index + 1}`),
        label,
        ...(notes ? { notes } : {}),
      };
    })
    .filter((o): o is ChosenOption => Boolean(o));
}

export type DecisionRecordBody = {
  chosenOptions?: unknown;
  rationale?: unknown;
  dissent?: unknown;
  expectedOutcome?: unknown;
  confidencePct?: unknown;
  preMortem?: unknown;
  reviewDueAt?: unknown;
};

export function parseConfidencePct(value: unknown): number {
  if (value === null || value === undefined || value === "") {
    throw new Error("Confidence (0–100%) is required");
  }
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    throw new Error("Confidence must be a number between 0 and 100");
  }
  return Math.round(n);
}

export function parseReviewDueAt(value: unknown, today: string = todayIso()): string {
  const raw = String(value ?? "").trim();
  if (!raw) throw new Error("Review date is required");
  if (parseIsoDate(raw) === null) throw new Error("Review date must be a valid YYYY-MM-DD date");
  if (raw < today) throw new Error("Review date cannot be in the past");
  return raw;
}

export function parseDecisionRecordInput(
  body: DecisionRecordBody,
  today: string = todayIso(),
): DecisionRecordInput {
  const chosenOptions = normalizeChosenOptions(body.chosenOptions);
  const rationale = String(body.rationale ?? "").trim();
  const dissent = String(body.dissent ?? "").trim();
  const expectedOutcome = String(body.expectedOutcome ?? "").trim();
  const preMortem = String(body.preMortem ?? "").trim();

  if (chosenOptions.length === 0) {
    throw new Error("At least one chosen option is required");
  }
  if (!rationale) {
    throw new Error("Rationale is required");
  }
  if (!expectedOutcome) {
    throw new Error("Expected outcome is required");
  }
  const confidencePct = parseConfidencePct(body.confidencePct);
  const reviewDueAt = parseReviewDueAt(body.reviewDueAt, today);

  return {
    chosenOptions,
    rationale,
    ...(dissent ? { dissent } : {}),
    expectedOutcome,
    confidencePct,
    ...(preMortem ? { preMortem } : {}),
    reviewDueAt,
  };
}

export function normalizeKeyAssumptions(value: unknown): KeyAssumption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const statement = String(row.statement ?? "").trim();
      if (!statement) return null;
      return {
        statement,
        confidence: String(row.confidence ?? "medium"),
        status: String(row.status ?? "open"),
      };
    })
    .filter((a): a is KeyAssumption => Boolean(a));
}

/** Spine honesty: Record requires a completed AssessmentReport while Decision is assessing. */
export function canCreateDecisionRecord(input: {
  decisionStatus: string;
  assessmentStatus: string | null | undefined;
}): boolean {
  return (
    input.decisionStatus === "assessing" && input.assessmentStatus === "completed"
  );
}

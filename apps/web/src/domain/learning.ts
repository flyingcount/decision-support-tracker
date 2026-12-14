/** OutcomeReview / Lesson domain types and pure helpers (no DB / framework imports). */

import {
  canUpdateAssumptionLearningFields,
  type AssumptionConfidence,
  type AssumptionStatus,
} from "@/domain/architect";

export type OutcomeReviewInput = {
  verdict: string;
  notes: string;
};

export type LessonInput = {
  body: string;
};

export type AssumptionLearningPatch = {
  assumptionId: string;
  confidence?: AssumptionConfidence;
  status?: AssumptionStatus;
};

export function parseOutcomeReviewInput(body: {
  verdict?: unknown;
  notes?: unknown;
}): OutcomeReviewInput {
  const verdict = String(body.verdict ?? "").trim();
  const notes = String(body.notes ?? "").trim();
  if (!verdict) {
    throw new Error("Outcome verdict is required");
  }
  return { verdict, notes };
}

export function parseLessonBody(body: unknown): string {
  const text = String(body ?? "").trim();
  if (!text) {
    throw new Error("Lesson body is required");
  }
  return text;
}

/** Re-export for Learning callers — confidence/status until reviewed. */
export const canUpdateAssumptionLearning = canUpdateAssumptionLearningFields;

/** Outcome Review is available after an immutable DecisionRecord exists. */
export function canCompleteOutcomeReview(decisionStatus: string): boolean {
  return decisionStatus === "decided";
}

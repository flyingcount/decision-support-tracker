/** OutcomeReview / Lesson domain types and pure helpers (no DB / framework imports). */

import {
  canUpdateAssumptionLearningFields,
  type AssumptionConfidence,
  type AssumptionStatus,
} from "@/domain/architect";

export const RESULT_VS_EXPECTATION = ["better", "as_expected", "worse"] as const;
export type ResultVsExpectation = (typeof RESULT_VS_EXPECTATION)[number];

export const RESULT_VS_EXPECTATION_LABELS: Record<ResultVsExpectation, string> = {
  better: "Better than expected",
  as_expected: "As expected",
  worse: "Worse than expected",
};

export type OutcomeReviewInput = {
  /** What actually happened. */
  verdict: string;
  notes: string;
  resultVsExpectation: ResultVsExpectation;
};

export function parseResultVsExpectation(value: unknown): ResultVsExpectation {
  const raw = String(value ?? "").trim();
  if (!raw) throw new Error("Compare the result with your prediction (better, as expected or worse)");
  if (!(RESULT_VS_EXPECTATION as readonly string[]).includes(raw)) {
    throw new Error("resultVsExpectation must be one of: better, as_expected, worse");
  }
  return raw as ResultVsExpectation;
}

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
  resultVsExpectation?: unknown;
}): OutcomeReviewInput {
  const verdict = String(body.verdict ?? "").trim();
  const notes = String(body.notes ?? "").trim();
  if (!verdict) {
    throw new Error("Outcome verdict is required");
  }
  const resultVsExpectation = parseResultVsExpectation(body.resultVsExpectation);
  return { verdict, notes, resultVsExpectation };
}

export type CalibrationRow = {
  confidencePct: number | null;
  resultVsExpectation: string | null;
};

export type CalibrationSummary = {
  reviewed: number;
  better: number;
  asExpected: number;
  worse: number;
  /** Mean stated confidence across reviewed decisions that recorded one. */
  averageConfidencePct: number | null;
  /** Share of reviewed decisions that came out as expected or better. */
  metOrBeatPct: number | null;
};

/** Compare stated confidence with how outcomes actually landed. */
export function summarizeCalibration(rows: CalibrationRow[]): CalibrationSummary {
  const judged = rows.filter((r) =>
    (RESULT_VS_EXPECTATION as readonly string[]).includes(r.resultVsExpectation ?? ""),
  );
  const better = judged.filter((r) => r.resultVsExpectation === "better").length;
  const asExpected = judged.filter((r) => r.resultVsExpectation === "as_expected").length;
  const worse = judged.filter((r) => r.resultVsExpectation === "worse").length;
  const withConfidence = judged.filter(
    (r): r is CalibrationRow & { confidencePct: number } => typeof r.confidencePct === "number",
  );
  return {
    reviewed: judged.length,
    better,
    asExpected,
    worse,
    averageConfidencePct: withConfidence.length
      ? Math.round(withConfidence.reduce((s, r) => s + r.confidencePct, 0) / withConfidence.length)
      : null,
    metOrBeatPct: judged.length ? Math.round(((better + asExpected) / judged.length) * 100) : null,
  };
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

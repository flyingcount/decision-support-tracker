/** Architect domain types and readiness rules (no DB / framework imports). */

export type SpecOption = {
  id: string;
  label: string;
  notes?: string;
};

export type SeatCharge = {
  seatKey: string;
  label: string;
  charge: string;
};

export type CouncilSpecDraft = {
  problemFraming: string;
  optionsUnderTest: SpecOption[];
  constraints: string[];
  successCriteria: string[];
  /**
   * Weight per success criterion (keyed by the criterion text), 1 (minor) to 5 (critical).
   * Criteria without an entry use DEFAULT_CRITERION_WEIGHT.
   */
  criterionWeights: Record<string, number>;
  seatCharges: SeatCharge[];
};

export const MIN_CRITERION_WEIGHT = 1;
export const MAX_CRITERION_WEIGHT = 5;
export const DEFAULT_CRITERION_WEIGHT = 3;

function clampWeight(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(MAX_CRITERION_WEIGHT, Math.max(MIN_CRITERION_WEIGHT, Math.round(n)));
}

/** Weight for one criterion, falling back to the default when unset or invalid. */
export function weightFor(criterion: string, weights: Record<string, number> | undefined): number {
  return clampWeight(weights?.[criterion]) ?? DEFAULT_CRITERION_WEIGHT;
}

/**
 * Keep only weights for criteria that exist, clamped to 1–5 integers.
 * Every current criterion gets an explicit entry so the snapshot is self-describing.
 */
export function normalizeCriterionWeights(
  criteria: string[],
  weights: unknown,
): Record<string, number> {
  const source =
    weights && typeof weights === "object" && !Array.isArray(weights)
      ? (weights as Record<string, unknown>)
      : {};
  const out: Record<string, number> = {};
  for (const criterion of criteria) {
    out[criterion] = clampWeight(source[criterion]) ?? DEFAULT_CRITERION_WEIGHT;
  }
  return out;
}

export type AssumptionConfidence = "low" | "medium" | "high";
export type AssumptionStatus = "open" | "validated" | "invalidated" | "retired";

/** Hardcoded MVP seats — no seat-definition admin in M2. */
export const DEFAULT_SEAT_CHARGES: SeatCharge[] = [
  {
    seatKey: "advocate",
    label: "Advocate",
    charge: "Argue for the strongest viable option and why it fits the success criteria.",
  },
  {
    seatKey: "skeptic",
    label: "Skeptic",
    charge: "Surface failure modes, hidden costs, and weak assumptions.",
  },
  {
    seatKey: "risk",
    label: "Risk Analyst",
    charge: "Rank downside risks and irreversibility; propose mitigations.",
  },
  {
    seatKey: "pragmatist",
    label: "Pragmatist",
    charge: "Prefer feasible paths given constraints and operator capacity.",
  },
];

export const INTERVIEW_STEPS = [
  { id: "framing", title: "Problem framing", prompt: "Restate the decision so a stranger could run a council on it." },
  { id: "options", title: "Options under test", prompt: "List the real options you want the council to compare." },
  { id: "constraints", title: "Constraints", prompt: "What hard limits must every option respect?" },
  { id: "criteria", title: "Success criteria", prompt: "How will you know the chosen option worked?" },
  { id: "seats", title: "Seat charges", prompt: "Confirm or tweak what each council seat must argue." },
  { id: "review", title: "Review draft", prompt: "Confirm the draft Council Specification before saving." },
] as const;

export type InterviewStepId = (typeof INTERVIEW_STEPS)[number]["id"];

export type SpecReadiness = {
  ready: boolean;
  missing: string[];
};

/** Critical fields that must be non-empty before deliberation can start (S2.2). */
export function assessSpecReadiness(spec: CouncilSpecDraft): SpecReadiness {
  const missing: string[] = [];
  if (!spec.problemFraming.trim()) missing.push("problem framing");
  if (!spec.optionsUnderTest.some((o) => o.label.trim())) missing.push("options under test");
  if (!spec.successCriteria.some((c) => c.trim())) missing.push("success criteria");
  if (!spec.seatCharges.some((s) => s.seatKey.trim() && s.charge.trim())) {
    missing.push("seat charges");
  }
  return { ready: missing.length === 0, missing };
}

/** Used by M3 deliberation start — throws when critical fields are empty. */
export function assertReadyForDeliberation(spec: CouncilSpecDraft): void {
  const readiness = assessSpecReadiness(spec);
  if (!readiness.ready) {
    throw new Error(`Cannot start deliberation; missing: ${readiness.missing.join(", ")}`);
  }
}

export function emptySpecDraft(): CouncilSpecDraft {
  return {
    problemFraming: "",
    optionsUnderTest: [],
    constraints: [],
    successCriteria: [],
    criterionWeights: {},
    seatCharges: DEFAULT_SEAT_CHARGES.map((s) => ({ ...s })),
  };
}

export function normalizeLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
}

export function optionsFromLines(raw: string): SpecOption[] {
  return normalizeLines(raw).map((label, index) => ({
    id: `opt_${index + 1}`,
    label,
  }));
}

export function linesFromOptions(options: SpecOption[]): string {
  return options.map((o) => o.label).join("\n");
}

export function linesFromStrings(values: string[]): string {
  return values.join("\n");
}

/**
 * Full assumption create/statement edit (M2).
 * Confidence/status may still update during Outcome Review while `decided` (M5).
 */
export function canEditAssumptions(decisionStatus: string): boolean {
  return decisionStatus !== "decided" && decisionStatus !== "reviewed";
}

/** Confidence/status during Outcome Review (status `decided`) until `reviewed`. */
export function canUpdateAssumptionLearningFields(decisionStatus: string): boolean {
  return canEditAssumptions(decisionStatus) || decisionStatus === "decided";
}

/** Spec is editable until deliberation starts (snapshot ADR). */
export function canEditSpecification(decisionStatus: string): boolean {
  return decisionStatus === "draft" || decisionStatus === "specifying";
}

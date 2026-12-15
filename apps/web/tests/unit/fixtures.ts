import { DEFAULT_SEAT_CHARGES, type CouncilSpecDraft } from "@/domain/architect";
import type { DeliberationInputSnapshot } from "@/domain/deliberation";

export function sampleSpec(overrides: Partial<CouncilSpecDraft> = {}): CouncilSpecDraft {
  return {
    problemFraming: "Should I move the consultancy onto retainers or keep project billing?",
    optionsUnderTest: [
      { id: "opt_1", label: "Move to retainers" },
      { id: "opt_2", label: "Keep project billing" },
      { id: "opt_3", label: "Hybrid: retainers for top 3 clients" },
    ],
    constraints: ["No more than 45 hours a week", "Cash buffer stays above 3 months"],
    successCriteria: ["Predictable monthly income", "Time for deep work", "Client satisfaction"],
    criterionWeights: {
      "Predictable monthly income": 5,
      "Time for deep work": 3,
      "Client satisfaction": 1,
    },
    seatCharges: DEFAULT_SEAT_CHARGES.map((s) => ({ ...s })),
    ...overrides,
  };
}

export function sampleSnapshot(spec = sampleSpec()): DeliberationInputSnapshot {
  return {
    decision: { id: "dec_1", question: "Retainers or projects?", context: "Solo consultancy" },
    specification: spec,
    assumptions: [
      { id: "a1", statement: "Top clients will accept retainers", confidence: "medium", status: "open" },
    ],
    snappedAt: "2026-12-01T00:00:00.000Z",
  };
}

import { describe, expect, it } from "vitest";
import {
  DEFAULT_CRITERION_WEIGHT,
  assessSpecReadiness,
  canEditAssumptions,
  canEditSpecification,
  canUpdateAssumptionLearningFields,
  emptySpecDraft,
  normalizeCriterionWeights,
  normalizeLines,
  optionsFromLines,
  weightFor,
} from "@/domain/architect";
import { sampleSpec } from "./fixtures";

describe("spec readiness", () => {
  it("lists every missing critical field for an empty draft", () => {
    const draft = { ...emptySpecDraft(), seatCharges: [] };
    expect(assessSpecReadiness(draft)).toEqual({
      ready: false,
      missing: ["problem framing", "options under test", "success criteria", "seat charges"],
    });
  });

  it("is ready when all critical fields are filled", () => {
    expect(assessSpecReadiness(sampleSpec()).ready).toBe(true);
  });
});

describe("line helpers", () => {
  it("strips bullets and blank lines", () => {
    expect(normalizeLines("- one\n\n* two\n• three  ")).toEqual(["one", "two", "three"]);
  });

  it("assigns stable positional option ids", () => {
    expect(optionsFromLines("A\nB")).toEqual([
      { id: "opt_1", label: "A" },
      { id: "opt_2", label: "B" },
    ]);
  });
});

describe("criterion weights", () => {
  it("defaults missing weights and clamps to 1–5 integers", () => {
    const weights = normalizeCriterionWeights(["a", "b", "c", "d"], {
      a: 9,
      b: 0,
      c: 2.6,
      stale: 4,
    });
    expect(weights).toEqual({ a: 5, b: 1, c: 3, d: DEFAULT_CRITERION_WEIGHT });
  });

  it("ignores non-object input", () => {
    expect(normalizeCriterionWeights(["a"], "nonsense")).toEqual({ a: DEFAULT_CRITERION_WEIGHT });
    expect(normalizeCriterionWeights(["a"], [5])).toEqual({ a: DEFAULT_CRITERION_WEIGHT });
  });

  it("weightFor falls back to the default", () => {
    expect(weightFor("x", {})).toBe(DEFAULT_CRITERION_WEIGHT);
    expect(weightFor("x", { x: 5 })).toBe(5);
    expect(weightFor("x", undefined)).toBe(DEFAULT_CRITERION_WEIGHT);
  });
});

describe("status gates", () => {
  it("locks the spec once deliberation starts", () => {
    expect(canEditSpecification("draft")).toBe(true);
    expect(canEditSpecification("specifying")).toBe(true);
    expect(canEditSpecification("deliberating")).toBe(false);
  });

  it("locks assumption statements after decided but allows learning fields until reviewed", () => {
    expect(canEditAssumptions("assessing")).toBe(true);
    expect(canEditAssumptions("decided")).toBe(false);
    expect(canUpdateAssumptionLearningFields("decided")).toBe(true);
    expect(canUpdateAssumptionLearningFields("reviewed")).toBe(false);
  });
});

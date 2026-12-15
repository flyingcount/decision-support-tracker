import { describe, expect, it } from "vitest";
import {
  canCompleteOutcomeReview,
  parseLessonBody,
  parseOutcomeReviewInput,
  summarizeCalibration,
} from "@/domain/learning";
import {
  canCreateDecisionRecord,
  normalizeChosenOptions,
  normalizeKeyAssumptions,
  parseConfidencePct,
  parseDecisionRecordInput,
  parseReviewDueAt,
} from "@/domain/record";

const TODAY = "2026-12-14";
const base = {
  chosenOptions: [{ id: "opt_1", label: "Retainers" }],
  rationale: "Income stability matters most.",
  expectedOutcome: "Monthly income varies by less than 20% within 6 months.",
  confidencePct: 70,
  reviewDueAt: "2027-06-14",
};

describe("parseDecisionRecordInput", () => {
  it("accepts a full calibrated record", () => {
    expect(
      parseDecisionRecordInput({ ...base, preMortem: "Clients refuse", dissent: " " }, TODAY),
    ).toEqual({
      chosenOptions: [{ id: "opt_1", label: "Retainers" }],
      rationale: "Income stability matters most.",
      expectedOutcome: "Monthly income varies by less than 20% within 6 months.",
      confidencePct: 70,
      preMortem: "Clients refuse",
      reviewDueAt: "2027-06-14",
    });
  });

  it("requires options, rationale, expected outcome, confidence and review date", () => {
    expect(() => parseDecisionRecordInput({ ...base, chosenOptions: [] }, TODAY)).toThrow(/option/);
    expect(() => parseDecisionRecordInput({ ...base, rationale: "" }, TODAY)).toThrow(/Rationale/);
    expect(() => parseDecisionRecordInput({ ...base, expectedOutcome: "" }, TODAY)).toThrow(/Expected/);
    expect(() => parseDecisionRecordInput({ ...base, confidencePct: undefined }, TODAY)).toThrow(/Confidence/);
    expect(() => parseDecisionRecordInput({ ...base, reviewDueAt: "" }, TODAY)).toThrow(/Review date/);
  });
});

describe("calibration field parsers", () => {
  it("validates confidence 0–100 and rounds", () => {
    expect(parseConfidencePct("64.6")).toBe(65);
    expect(parseConfidencePct(0)).toBe(0);
    expect(() => parseConfidencePct(101)).toThrow();
    expect(() => parseConfidencePct("abc")).toThrow();
  });

  it("validates the review date", () => {
    expect(parseReviewDueAt(TODAY, TODAY)).toBe(TODAY);
    expect(() => parseReviewDueAt("2026-12-13", TODAY)).toThrow(/past/);
    expect(() => parseReviewDueAt("2027-02-30", TODAY)).toThrow(/valid/);
    expect(() => parseReviewDueAt("14/12/2026", TODAY)).toThrow(/valid/);
  });

  it("normalizes key assumptions and chosen options", () => {
    expect(
      normalizeKeyAssumptions([{ statement: " A ", confidence: "high" }, { statement: "" }, null]),
    ).toEqual([{ statement: "A", confidence: "high", status: "open" }]);
    expect(normalizeChosenOptions(["X", { optionLabel: "Y", optionId: "o2" }])).toEqual([
      { id: "opt_1", label: "X" },
      { id: "o2", label: "Y" },
    ]);
  });

  it("gates record creation on a completed assessment", () => {
    expect(canCreateDecisionRecord({ decisionStatus: "assessing", assessmentStatus: "completed" })).toBe(true);
    expect(canCreateDecisionRecord({ decisionStatus: "assessing", assessmentStatus: "running" })).toBe(false);
  });
});

describe("outcome review", () => {
  it("requires a verdict and a comparison with the prediction", () => {
    expect(
      parseOutcomeReviewInput({ verdict: "Income steadied", notes: "", resultVsExpectation: "as_expected" }),
    ).toEqual({ verdict: "Income steadied", notes: "", resultVsExpectation: "as_expected" });
    expect(() => parseOutcomeReviewInput({ verdict: "x" })).toThrow(/prediction/);
    expect(() => parseOutcomeReviewInput({ verdict: "x", resultVsExpectation: "meh" })).toThrow(
      /one of/,
    );
    expect(() => parseOutcomeReviewInput({ verdict: "", resultVsExpectation: "worse" })).toThrow(
      /verdict/,
    );
  });

  it("only allows review once decided", () => {
    expect(canCompleteOutcomeReview("decided")).toBe(true);
    expect(canCompleteOutcomeReview("assessing")).toBe(false);
  });

  it("requires lesson text", () => {
    expect(parseLessonBody("  keep it ")).toBe("keep it");
    expect(() => parseLessonBody(" ")).toThrow();
  });
});

describe("summarizeCalibration", () => {
  it("compares stated confidence with outcomes", () => {
    const s = summarizeCalibration([
      { confidencePct: 90, resultVsExpectation: "worse" },
      { confidencePct: 80, resultVsExpectation: "as_expected" },
      { confidencePct: 70, resultVsExpectation: "worse" },
      { confidencePct: null, resultVsExpectation: "better" },
      { confidencePct: 50, resultVsExpectation: null }, // legacy review, not judged
    ]);
    expect(s).toEqual({
      reviewed: 4,
      better: 1,
      asExpected: 1,
      worse: 2,
      averageConfidencePct: 80,
      metOrBeatPct: 50,
    });
  });

  it("handles no data", () => {
    expect(summarizeCalibration([])).toMatchObject({ reviewed: 0, averageConfidencePct: null, metOrBeatPct: null });
  });
});

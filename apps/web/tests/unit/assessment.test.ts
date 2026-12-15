import { describe, expect, it } from "vitest";
import {
  ASSESSMENT_TARGETS_MARKER,
  assessmentJsonSchema,
  buildAssessmentPrompt,
  computeWeightedScores,
  isReadyToDecide,
  parseAssessmentOutput,
  type AssessmentOutput,
} from "@/domain/assessment";
import { LlmOutputValidationError } from "@/domain/deliberation";
import { sampleSpec } from "./fixtures";

const spec = sampleSpec();

function scores(map: Record<string, number[]>): AssessmentOutput["optionScores"] {
  return Object.entries(map).map(([optionId, values]) => ({
    optionId,
    criteria: spec.successCriteria.map((criterion, i) => ({
      criterion,
      score: values[i],
      rationale: `r${i}`,
    })),
  }));
}

describe("computeWeightedScores", () => {
  it("computes overall as the weighted average using spec weights", () => {
    // weights 5, 3, 1 (total 9)
    const { options, weights } = computeWeightedScores(
      spec,
      scores({ opt_1: [0.9, 0.3, 0.5], opt_2: [0.2, 0.9, 0.9], opt_3: [0.7, 0.6, 0.8] }),
    );
    expect(weights).toEqual({
      "Predictable monthly income": 5,
      "Time for deep work": 3,
      "Client satisfaction": 1,
    });
    const byId = Object.fromEntries(options.map((o) => [o.optionId, o]));
    expect(byId.opt_1.overall).toBeCloseTo((5 * 0.9 + 3 * 0.3 + 1 * 0.5) / 9, 3);
    expect(byId.opt_2.overall).toBeCloseTo((5 * 0.2 + 3 * 0.9 + 1 * 0.9) / 9, 3);
    expect(byId.opt_3.overall).toBeCloseTo((5 * 0.7 + 3 * 0.6 + 1 * 0.8) / 9, 3);
    // contributions sum to overall
    for (const o of options) {
      const sum = o.criteria.reduce((s, c) => s + (c.contribution ?? 0), 0);
      expect(sum).toBeCloseTo(o.overall, 2);
    }
  });

  it("ranks by score, not list position", () => {
    const { options } = computeWeightedScores(
      spec,
      scores({ opt_1: [0.1, 0.1, 0.1], opt_2: [0.5, 0.5, 0.5], opt_3: [0.9, 0.9, 0.9] }),
    );
    expect(options.map((o) => [o.optionId, o.rank])).toEqual([
      ["opt_1", 3],
      ["opt_2", 2],
      ["opt_3", 1],
    ]);
  });

  it("changing weights changes the winner", () => {
    const raw = scores({ opt_1: [0.9, 0.2, 0.5], opt_2: [0.3, 0.9, 0.5], opt_3: [0.5, 0.5, 0.5] });
    const incomeFirst = computeWeightedScores(spec, raw).options.find((o) => o.rank === 1);
    const deepWorkFirst = computeWeightedScores(
      { ...spec, criterionWeights: { "Predictable monthly income": 1, "Time for deep work": 5, "Client satisfaction": 1 } },
      raw,
    ).options.find((o) => o.rank === 1);
    expect(incomeFirst?.optionId).toBe("opt_1");
    expect(deepWorkFirst?.optionId).toBe("opt_2");
  });

  it("uses a flagged neutral score for missing criteria and options", () => {
    const { options } = computeWeightedScores(spec, [
      { optionId: "opt_1", criteria: [{ criterion: "predictable  MONTHLY income", score: 1, rationale: "" }] },
    ]);
    const o1 = options.find((o) => o.optionId === "opt_1")!;
    expect(o1.criteria[0].score).toBe(1); // matched case/whitespace-insensitively
    expect(o1.criteria[1].score).toBe(0.5);
    expect(o1.criteria[1].note).toMatch(/Not scored/);
    const o2 = options.find((o) => o.optionId === "opt_2")!;
    expect(o2.overall).toBe(0.5);
  });
});

const validOutput = {
  summary: "Retainers win on income.",
  tradeoffs: [
    { title: "Income vs freedom", description: "Retainers trade flexibility for stability.", favorsOptionId: "opt_1" },
    { title: "Unknown", description: "Something", favorsOptionId: null },
  ],
  optionScores: scores({ opt_1: [0.9, 0.4, 0.6], opt_2: [0.3, 0.8, 0.7], opt_3: [0.7, 0.6, 0.7] }),
  recommendation: "Lean towards the hybrid unless top clients refuse.",
  confidence: 0.64,
};

describe("parseAssessmentOutput", () => {
  it("maps validated output to stored fields with weighted scores", () => {
    const fields = parseAssessmentOutput(JSON.stringify(validOutput), spec, {
      provider: "openai",
      model: "gpt-test",
    });
    expect(fields.tradeoffs[0].favors).toBe("Move to retainers");
    expect(fields.tradeoffs[1].favors).toBeUndefined();
    expect(fields.scores.method).toBe("weighted_average");
    expect(fields.scores.generatedBy).toEqual({ provider: "openai", model: "gpt-test" });
    expect(fields.scores.options).toHaveLength(3);
    expect(fields.confidence).toBe(0.64);
  });

  it("ignores any overall score the LLM tries to supply", () => {
    const tampered = {
      ...validOutput,
      optionScores: validOutput.optionScores.map((o) => ({ ...o, overall: 0.99 })),
    };
    const fields = parseAssessmentOutput(JSON.stringify(tampered), spec);
    expect(fields.scores.options.every((o) => o.overall !== 0.99)).toBe(true);
  });

  it("throws on invalid output", () => {
    expect(() => parseAssessmentOutput("{}", spec)).toThrow(LlmOutputValidationError);
    expect(() =>
      parseAssessmentOutput(JSON.stringify({ ...validOutput, confidence: 2 }), spec),
    ).toThrow(/confidence/);
  });
});

describe("buildAssessmentPrompt", () => {
  it("includes weights and a machine-readable targets line", () => {
    const prompt = buildAssessmentPrompt({
      decision: { id: "d", question: "Q", context: "" },
      specification: spec,
      deliberation: { id: "r", status: "completed", synthesis: null, perspectives: [] },
    });
    expect(prompt).toContain("Predictable monthly income (weight 5/5)");
    const line = prompt.split("\n").find((l) => l.startsWith(ASSESSMENT_TARGETS_MARKER))!;
    const targets = JSON.parse(line.slice(ASSESSMENT_TARGETS_MARKER.length));
    expect(targets.options).toHaveLength(3);
    expect(targets.criteria[0]).toEqual({ criterion: "Predictable monthly income", weight: 5 });
    expect(prompt).toMatch(/do not let list order influence/i);
  });
});

describe("assessment JSON schema", () => {
  it("requires every declared property at each object level (strict mode)", () => {
    function check(node: unknown) {
      if (!node || typeof node !== "object") return;
      const n = node as Record<string, unknown>;
      if (n.type === "object") {
        expect(n.additionalProperties).toBe(false);
        expect([...(n.required as string[])].sort()).toEqual(
          Object.keys(n.properties as object).sort(),
        );
      }
      for (const v of Object.values(n)) check(v);
    }
    check(assessmentJsonSchema.schema);
  });
});

describe("isReadyToDecide", () => {
  it("requires assessing + completed", () => {
    expect(isReadyToDecide({ decisionStatus: "assessing", assessmentStatus: "completed" })).toBe(true);
    expect(isReadyToDecide({ decisionStatus: "assessing", assessmentStatus: "failed" })).toBe(false);
    expect(isReadyToDecide({ decisionStatus: "decided", assessmentStatus: "completed" })).toBe(false);
  });
});

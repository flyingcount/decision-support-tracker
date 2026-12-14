import { describe, expect, it } from "vitest";
import { DEFAULT_SEAT_CHARGES } from "@/domain/architect";
import {
  LlmOutputValidationError,
  buildSeatPrompt,
  buildSeatSystemPrompt,
  buildSynthesis,
  parsePerspectiveOutput,
  perspectiveJsonSchema,
  seatsFromSnapshot,
} from "@/domain/deliberation";
import { sampleSnapshot } from "./fixtures";

const valid = {
  stance: "Retainers fit the income goal.",
  risks: ["Clients balk at commitment"],
  recommendation: "Pilot retainers with two clients.",
  confidence: 0.7,
  dissent: "",
};

describe("parsePerspectiveOutput", () => {
  it("accepts schema-valid output", () => {
    expect(parsePerspectiveOutput(JSON.stringify(valid))).toEqual(valid);
  });

  it("rejects non-JSON", () => {
    expect(() => parsePerspectiveOutput("not json")).toThrow(LlmOutputValidationError);
  });

  it("rejects missing fields and out-of-range confidence", () => {
    expect(() => parsePerspectiveOutput(JSON.stringify({ ...valid, stance: "" }))).toThrow(/stance/);
    expect(() => parsePerspectiveOutput(JSON.stringify({ ...valid, confidence: 1.4 }))).toThrow(
      /confidence/,
    );
    const { risks: _risks, ...noRisks } = valid;
    expect(() => parsePerspectiveOutput(JSON.stringify(noRisks))).toThrow(/risks/);
  });
});

describe("seat prompts", () => {
  const snapshot = sampleSnapshot();
  const seats = seatsFromSnapshot(snapshot);

  it("gives every default seat a distinct system prompt", () => {
    const prompts = DEFAULT_SEAT_CHARGES.map(buildSeatSystemPrompt);
    expect(new Set(prompts).size).toBe(prompts.length);
    expect(prompts[0]).toMatch(/strongest honest case/i);
    expect(prompts[1]).toMatch(/kill criterion/i);
    expect(prompts[2]).toMatch(/irreversible/i);
    expect(prompts[3]).toMatch(/feasibility/i);
  });

  it("grounds the user prompt in the spec, including weights and assumptions", () => {
    const prompt = buildSeatPrompt({ seat: seats[0], snapshot });
    expect(prompt).toContain("Move to retainers");
    expect(prompt).toContain("Predictable monthly income (weight 5/5)");
    expect(prompt).toContain("Client satisfaction (weight 1/5)");
    expect(prompt).toContain("Cash buffer stays above 3 months");
    expect(prompt).toContain("Top clients will accept retainers");
  });

  it("falls back to the operator's charge for custom seats", () => {
    const custom = { seatKey: "finance", label: "Finance", charge: "Model the cash flow." };
    expect(buildSeatSystemPrompt(custom)).toContain("Your lens: Model the cash flow.");
  });
});

describe("perspective JSON schema", () => {
  it("is strict-mode compatible (all properties required, no extras)", () => {
    const schema = perspectiveJsonSchema.schema as {
      required: string[];
      properties: Record<string, unknown>;
      additionalProperties: boolean;
    };
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
  });
});

describe("buildSynthesis", () => {
  it("collects recommendations, dissent and risks", () => {
    const s = buildSynthesis([
      { seatKey: "advocate", fields: valid },
      { seatKey: "skeptic", fields: { ...valid, dissent: "Too early" } },
    ]);
    expect(s.pointsOfAgreement).toHaveLength(2);
    expect(s.pointsOfTension).toEqual(["Too early"]);
    expect(s.openQuestions[0]).toContain("Clients balk");
  });

  it("handles no perspectives", () => {
    expect(buildSynthesis([]).summary).toMatch(/No seat perspectives/);
  });
});

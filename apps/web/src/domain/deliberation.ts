/** Deliberation domain types and pure helpers (no DB / framework imports). */

import { z } from "zod";
import { weightFor, type CouncilSpecDraft, type SeatCharge } from "@/domain/architect";

export type DeliberationReportStatus = "pending" | "running" | "completed" | "failed";

export type PerspectiveFields = {
  stance: string;
  risks: string[];
  recommendation: string;
  confidence: number;
  dissent: string;
};

export type DeliberationSynthesis = {
  summary: string;
  pointsOfAgreement: string[];
  pointsOfTension: string[];
  openQuestions: string[];
};

export type DeliberationInputSnapshot = {
  decision: {
    id: string;
    question: string;
    context: string;
  };
  specification: CouncilSpecDraft;
  assumptions: Array<{
    id: string;
    statement: string;
    confidence: string;
    status: string;
  }>;
  snappedAt: string;
};

export function clampConfidence(value: number): number {
  if (Number.isNaN(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

/** Zod schema used to validate every seat response (stub or real LLM). */
export const perspectiveOutputSchema = z.object({
  stance: z.string().trim().min(1),
  risks: z.array(z.string().trim().min(1)).max(8),
  recommendation: z.string().trim().min(1),
  confidence: z.number().min(0).max(1),
  dissent: z.string(),
});

/** JSON Schema sent to the LLM (OpenAI structured outputs, strict mode). */
export const perspectiveJsonSchema: { name: string; schema: Record<string, unknown> } = {
  name: "council_perspective",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["stance", "risks", "recommendation", "confidence", "dissent"],
    properties: {
      stance: {
        type: "string",
        description: "One or two sentences: this seat's position on the decision.",
      },
      risks: {
        type: "array",
        items: { type: "string" },
        description: "Up to 5 specific risks, each tied to a named option, constraint or assumption.",
      },
      recommendation: {
        type: "string",
        description: "What the operator should do next, naming the option(s) concerned.",
      },
      confidence: {
        type: "number",
        description: "This seat's confidence in its recommendation, 0 to 1.",
      },
      dissent: {
        type: "string",
        description: "Where this seat disagrees with the likely consensus. Empty string if none.",
      },
    },
  },
};

export class LlmOutputValidationError extends Error {
  constructor(what: string, detail: string) {
    super(`${what} output failed validation: ${detail}`);
    this.name = "LlmOutputValidationError";
  }
}

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

export function parseJsonObject(content: string, what: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw new LlmOutputValidationError(what, "response was not valid JSON");
  }
}

/** Parse and validate a seat response. Throws LlmOutputValidationError when invalid. */
export function parsePerspectiveOutput(content: string): PerspectiveFields {
  const result = perspectiveOutputSchema.safeParse(parseJsonObject(content, "Seat"));
  if (!result.success) {
    throw new LlmOutputValidationError("Seat", formatZodIssues(result.error));
  }
  const data = result.data;
  return {
    stance: data.stance,
    risks: data.risks,
    recommendation: data.recommendation,
    confidence: clampConfidence(data.confidence),
    dissent: data.dissent.trim(),
  };
}

/**
 * Seat-specific instructions. Each seat has a distinct job so the four perspectives
 * do not collapse into the same generic advice.
 */
const SEAT_LENSES: Record<string, string> = {
  advocate: [
    "Build the strongest honest case FOR the option that best fits the weighted success criteria.",
    "Name that option explicitly and explain which high-weight criteria it wins on and why.",
    "Acknowledge its single biggest weakness, then say why it is still worth it.",
  ].join(" "),
  skeptic: [
    "Attack the leading option and the operator's assumptions.",
    "Identify the weakest assumption (quote it), the hidden costs, and what evidence would change your mind.",
    "Propose a concrete kill criterion: an observable signal that should stop or reverse the decision.",
  ].join(" "),
  risk: [
    "Rank the downside risks of each option by likelihood x impact, and flag anything irreversible.",
    "Prefer options whose worst case is survivable. For each top risk give one concrete mitigation.",
    "Say which option has the least dangerous tail, even if it is not the most attractive.",
  ].join(" "),
  pragmatist: [
    "Judge feasibility: can the operator actually execute each option within the stated constraints, time and capacity?",
    "Name the first concrete step for the option you favour and what it would cost in time/money/attention.",
    "Reject options that look optimal on paper but exceed real capacity.",
  ].join(" "),
};

export function seatLens(seat: SeatCharge): string {
  return SEAT_LENSES[seat.seatKey] ?? seat.charge;
}

export function buildSeatSystemPrompt(seat: SeatCharge): string {
  return [
    `You are the ${seat.label} seat (${seat.seatKey}) on a personal decision council.`,
    `Charge from the operator: ${seat.charge}`,
    `Your lens: ${seatLens(seat)}`,
    "Ground every point in the specific options, constraints, success criteria and assumptions you are given. Refer to options by their label.",
    "Do not give generic advice that would apply to any decision. Do not decide for the operator.",
    "Be concise. Respond only with JSON matching the provided schema.",
  ].join("\n");
}

export function buildSeatPrompt(input: {
  seat: SeatCharge;
  snapshot: DeliberationInputSnapshot;
}): string {
  const { seat, snapshot } = input;
  const spec = snapshot.specification;
  const options = spec.optionsUnderTest
    .map((o) => `- ${o.label}${o.notes ? ` (${o.notes})` : ""}`)
    .join("\n");
  const constraints = spec.constraints.map((c) => `- ${c}`).join("\n");
  const criteria = spec.successCriteria
    .map((c) => `- ${c} (weight ${weightFor(c, spec.criterionWeights)}/5)`)
    .join("\n");
  const assumptions = snapshot.assumptions
    .map((a) => `- [${a.confidence}/${a.status}] ${a.statement}`)
    .join("\n");

  return [
    `Decision: ${snapshot.decision.question}`,
    snapshot.decision.context ? `Context: ${snapshot.decision.context}` : null,
    `Problem framing: ${spec.problemFraming}`,
    `Options under test:\n${options || "- (none)"}`,
    `Constraints:\n${constraints || "- (none)"}`,
    `Success criteria (weights: 1 = minor, 5 = critical):\n${criteria || "- (none)"}`,
    `Assumptions:\n${assumptions || "- (none)"}`,
    `Your seat (${seat.label} / ${seat.seatKey}): ${seatLens(seat)}`,
    "Respond as JSON with keys: stance, risks (string[]), recommendation, confidence (0-1), dissent.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function buildSynthesis(
  perspectives: Array<{ seatKey: string; fields: PerspectiveFields }>,
): DeliberationSynthesis {
  const recommendations = perspectives.map(
    (p) => `${p.seatKey}: ${p.fields.recommendation}`,
  );
  const tensions = perspectives
    .map((p) => p.fields.dissent.trim())
    .filter(Boolean);
  const risks = perspectives.flatMap((p) => p.fields.risks).slice(0, 8);

  return {
    summary:
      perspectives.length === 0
        ? "No seat perspectives were produced."
        : `Council produced ${perspectives.length} seat perspectives. Review stance, risks, and recommendations before assessment.`,
    pointsOfAgreement: recommendations,
    pointsOfTension: tensions.length
      ? tensions
      : ["No explicit dissent recorded across seats."],
    openQuestions: risks.length
      ? risks.map((r) => `Risk to resolve: ${r}`)
      : ["Confirm which tradeoffs matter most to the Operator."],
  };
}

export function seatsFromSnapshot(snapshot: DeliberationInputSnapshot): SeatCharge[] {
  return snapshot.specification.seatCharges.filter(
    (s) => s.seatKey.trim() && s.charge.trim(),
  );
}

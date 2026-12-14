/** Assessment domain types and pure helpers (no DB / framework imports). */

import { z } from "zod";
import { weightFor, type CouncilSpecDraft } from "@/domain/architect";
import {
  LlmOutputValidationError,
  clampConfidence,
  parseJsonObject,
  type DeliberationSynthesis,
  type PerspectiveFields,
} from "@/domain/deliberation";

export type AssessmentReportStatus = "pending" | "running" | "completed" | "failed";

export type AssessmentTradeoff = {
  title: string;
  description: string;
  favors?: string;
};

export type CriterionScore = {
  criterion: string;
  /** 0–1 score from the assessor for this option on this criterion. */
  score: number;
  /** Operator-set weight (1–5) from the Council Specification. Absent on legacy reports. */
  weight?: number;
  /** weight × score / total weight — the share of `overall` this criterion contributes. */
  contribution?: number;
  note?: string;
};

export type OptionScore = {
  optionId: string;
  optionLabel: string;
  /** Weighted average of criterion scores (weights from the spec). */
  overall: number;
  criteria: CriterionScore[];
  rank?: number;
};

export type AssessmentGeneratedBy = { provider: string; model: string };

export type AssessmentScores = {
  options: OptionScore[];
  summary?: string;
  /** "weighted_average" when overall scores were computed from spec weights. */
  method?: "weighted_average";
  weights?: Record<string, number>;
  generatedBy?: AssessmentGeneratedBy;
};

export type AssessmentFields = {
  tradeoffs: AssessmentTradeoff[];
  scores: AssessmentScores;
  recommendation: string;
  confidence: number;
};

export type AssessmentInputContext = {
  decision: {
    id: string;
    question: string;
    context: string;
  };
  specification: CouncilSpecDraft;
  deliberation: {
    id: string;
    status: string;
    synthesis: DeliberationSynthesis | null;
    perspectives: Array<{ seatKey: string; fields: PerspectiveFields }>;
  };
};

/** Raw assessor output (validated with zod). Overall scores are NOT taken from the LLM. */
export const assessmentOutputSchema = z.object({
  summary: z.string(),
  tradeoffs: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        description: z.string().trim().min(1),
        favorsOptionId: z.string().nullable(),
      }),
    )
    .max(8),
  optionScores: z.array(
    z.object({
      optionId: z.string().min(1),
      criteria: z.array(
        z.object({
          criterion: z.string().min(1),
          score: z.number().min(0).max(1),
          rationale: z.string(),
        }),
      ),
    }),
  ),
  recommendation: z.string().trim().min(1),
  confidence: z.number().min(0).max(1),
});

export type AssessmentOutput = z.infer<typeof assessmentOutputSchema>;

export const assessmentJsonSchema: { name: string; schema: Record<string, unknown> } = {
  name: "assessment_report",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["summary", "tradeoffs", "optionScores", "recommendation", "confidence"],
    properties: {
      summary: { type: "string", description: "Two or three sentences summarising the comparison." },
      tradeoffs: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "description", "favorsOptionId"],
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            favorsOptionId: {
              type: ["string", "null"],
              description: "Option id this tradeoff favours, or null.",
            },
          },
        },
      },
      optionScores: {
        type: "array",
        description: "One entry per option; each must score every success criterion.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["optionId", "criteria"],
          properties: {
            optionId: { type: "string" },
            criteria: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["criterion", "score", "rationale"],
                properties: {
                  criterion: { type: "string", description: "Exact criterion text from the spec." },
                  score: { type: "number", description: "0 = fails the criterion, 1 = fully meets it." },
                  rationale: { type: "string", description: "One sentence of evidence for the score." },
                },
              },
            },
          },
        },
      },
      recommendation: {
        type: "string",
        description: "Non-binding recommendation naming the option and the key condition for it.",
      },
      confidence: { type: "number", description: "Confidence in the recommendation, 0 to 1." },
    },
  },
};

const NEUTRAL_SCORE = 0.5;

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Deterministically compute overall option scores as the weighted average of
 * per-criterion scores, using the operator's weights from the spec.
 * Missing criterion scores fall back to a neutral 0.5 and are flagged in the note.
 */
export function computeWeightedScores(
  spec: Pick<CouncilSpecDraft, "optionsUnderTest" | "successCriteria" | "criterionWeights">,
  optionScores: AssessmentOutput["optionScores"],
): { options: OptionScore[]; weights: Record<string, number> } {
  const weights: Record<string, number> = {};
  for (const c of spec.successCriteria) weights[c] = weightFor(c, spec.criterionWeights);
  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);

  const options: OptionScore[] = spec.optionsUnderTest.map((option) => {
    const raw =
      optionScores.find((o) => o.optionId === option.id) ??
      optionScores.find((o) => normalizeKey(o.optionId) === normalizeKey(option.label));

    const criteria: CriterionScore[] = spec.successCriteria.map((criterion) => {
      const weight = weights[criterion];
      const match = raw?.criteria.find((c) => normalizeKey(c.criterion) === normalizeKey(criterion));
      const score = match ? clampConfidence(match.score) : NEUTRAL_SCORE;
      const note = match
        ? match.rationale.trim() || undefined
        : "Not scored by the assessor — neutral 0.50 used.";
      return {
        criterion,
        score: round3(score),
        weight,
        contribution: totalWeight > 0 ? round3((weight * score) / totalWeight) : 0,
        ...(note ? { note } : {}),
      };
    });

    const overall =
      totalWeight > 0
        ? criteria.reduce((sum, c) => sum + (c.weight ?? 0) * c.score, 0) / totalWeight
        : NEUTRAL_SCORE;

    return { optionId: option.id, optionLabel: option.label, overall: round3(overall), criteria };
  });

  const ranked = [...options].sort((a, b) => b.overall - a.overall);
  for (const o of options) o.rank = ranked.indexOf(o) + 1;

  return { options, weights };
}

/** Validate assessor output and turn it into stored AssessmentFields. Throws when invalid. */
export function parseAssessmentOutput(
  content: string,
  spec: Pick<CouncilSpecDraft, "optionsUnderTest" | "successCriteria" | "criterionWeights">,
  generatedBy?: AssessmentGeneratedBy,
): AssessmentFields {
  const result = assessmentOutputSchema.safeParse(parseJsonObject(content, "Assessment"));
  if (!result.success) {
    const detail = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new LlmOutputValidationError("Assessment", detail);
  }
  const data = result.data;
  const labelById = new Map(spec.optionsUnderTest.map((o) => [o.id, o.label]));
  const { options, weights } = computeWeightedScores(spec, data.optionScores);

  return {
    tradeoffs: data.tradeoffs.map((t) => {
      const favors = t.favorsOptionId ? labelById.get(t.favorsOptionId) ?? t.favorsOptionId : "";
      return { title: t.title, description: t.description, ...(favors ? { favors } : {}) };
    }),
    scores: {
      options,
      summary: data.summary,
      method: "weighted_average",
      weights,
      ...(generatedBy ? { generatedBy } : {}),
    },
    recommendation: data.recommendation,
    confidence: clampConfidence(data.confidence),
  };
}

/** Machine-readable option/criteria block embedded in the assessment prompt. */
export function assessmentTargets(spec: CouncilSpecDraft) {
  return {
    options: spec.optionsUnderTest.map((o) => ({ id: o.id, label: o.label })),
    criteria: spec.successCriteria.map((c) => ({
      criterion: c,
      weight: weightFor(c, spec.criterionWeights),
    })),
  };
}

export const ASSESSMENT_TARGETS_MARKER = "SCORING TARGETS (JSON):";

export function buildAssessmentPrompt(input: AssessmentInputContext): string {
  const { decision, specification, deliberation } = input;
  const options = specification.optionsUnderTest
    .map((o) => `- [${o.id}] ${o.label}${o.notes ? ` (${o.notes})` : ""}`)
    .join("\n");
  const constraints = specification.constraints.map((c) => `- ${c}`).join("\n");
  const criteria = specification.successCriteria
    .map((c) => `- ${c} (weight ${weightFor(c, specification.criterionWeights)}/5)`)
    .join("\n");
  const perspectives = deliberation.perspectives
    .map(
      (p) =>
        `- ${p.seatKey}: stance=${p.fields.stance}; recommendation=${p.fields.recommendation}; confidence=${p.fields.confidence}; risks=${p.fields.risks.join("; ") || "none"}; dissent=${p.fields.dissent || "none"}`,
    )
    .join("\n");
  const synthesis = deliberation.synthesis
    ? [
        `Summary: ${deliberation.synthesis.summary}`,
        `Agreement: ${deliberation.synthesis.pointsOfAgreement.join("; ") || "n/a"}`,
        `Tension: ${deliberation.synthesis.pointsOfTension.join("; ") || "n/a"}`,
        `Open questions: ${deliberation.synthesis.openQuestions.join("; ") || "n/a"}`,
      ].join("\n")
    : "(no synthesis)";

  return [
    `Decision: ${decision.question}`,
    decision.context ? `Context: ${decision.context}` : null,
    `Problem framing: ${specification.problemFraming}`,
    `Options under test:\n${options || "- (none)"}`,
    `Constraints:\n${constraints || "- (none)"}`,
    `Success criteria (weights: 1 = minor, 5 = critical):\n${criteria || "- (none)"}`,
    `Deliberation report ${deliberation.id} (${deliberation.status})`,
    `Synthesis:\n${synthesis}`,
    `Perspectives:\n${perspectives || "- (none)"}`,
    `${ASSESSMENT_TARGETS_MARKER} ${JSON.stringify(assessmentTargets(specification))}`,
    [
      "Produce a non-binding assessment for the operator.",
      "Score EVERY option against EVERY success criterion above (use the option id and the exact criterion text), 0 to 1, each with one sentence of evidence drawn from the spec and the council perspectives.",
      "Score each option on its merits — do not let list order influence scores. Options that violate a constraint should score low on the affected criteria.",
      "Do not compute overall scores; the app computes a weighted average from the operator's weights.",
      "Name the 2–4 tradeoffs that actually separate the options.",
      "The recommendation is decide-support only: name the option you lean towards and the condition under which you would change your mind. Never decide for the operator.",
    ].join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Decision is ready for Operator Record once AssessmentReport is completed. */
export function isReadyToDecide(input: {
  decisionStatus: string;
  assessmentStatus: string | null | undefined;
}): boolean {
  return input.decisionStatus === "assessing" && input.assessmentStatus === "completed";
}

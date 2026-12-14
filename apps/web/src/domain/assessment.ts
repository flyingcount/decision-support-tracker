/** Assessment domain types and pure helpers (no DB / framework imports). */

import { clampConfidence } from "@/domain/deliberation";
import type { CouncilSpecDraft } from "@/domain/architect";
import type { DeliberationSynthesis, PerspectiveFields } from "@/domain/deliberation";

export type AssessmentReportStatus = "pending" | "running" | "completed" | "failed";

export type AssessmentTradeoff = {
  title: string;
  description: string;
  favors?: string;
};

export type OptionScore = {
  optionId: string;
  optionLabel: string;
  overall: number;
  criteria: Array<{ criterion: string; score: number; note?: string }>;
};

export type AssessmentScores = {
  options: OptionScore[];
  summary?: string;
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

function asNumber(value: unknown, fallback = 0.5): number {
  if (typeof value === "number") return clampConfidence(value);
  const n = Number(value);
  return Number.isFinite(n) ? clampConfidence(n) : fallback;
}

function asTradeoffs(value: unknown): AssessmentTradeoff[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const title = String(row.title ?? row.dimension ?? "").trim();
      const description = String(row.description ?? row.note ?? "").trim();
      if (!title && !description) return null;
      const favors = String(row.favors ?? "").trim();
      return {
        title: title || "Tradeoff",
        description: description || title,
        ...(favors ? { favors } : {}),
      };
    })
    .filter((t): t is AssessmentTradeoff => Boolean(t));
}

function asOptionScores(value: unknown): OptionScore[] {
  if (!value || typeof value !== "object") return [];

  // Preferred shape: { options: [...] }
  const root = value as Record<string, unknown>;
  const list = Array.isArray(root.options)
    ? root.options
    : Array.isArray(value)
      ? value
      : null;

  if (list) {
    return list
      .map((item, index) => {
        if (!item || typeof item !== "object") return null;
        const row = item as Record<string, unknown>;
        const optionLabel =
          String(row.optionLabel ?? row.label ?? row.option ?? "").trim() ||
          `Option ${index + 1}`;
        const optionId = String(row.optionId ?? row.id ?? `opt_${index + 1}`);
        const criteriaRaw = Array.isArray(row.criteria) ? row.criteria : [];
        const criteria = criteriaRaw
          .map((c) => {
            if (!c || typeof c !== "object") return null;
            const crit = c as Record<string, unknown>;
            const criterion = String(crit.criterion ?? crit.name ?? "").trim();
            if (!criterion) return null;
            return {
              criterion,
              score: asNumber(crit.score, 0.5),
              ...(String(crit.note ?? "").trim()
                ? { note: String(crit.note).trim() }
                : {}),
            };
          })
          .filter((c): c is NonNullable<typeof c> => Boolean(c));

        return {
          optionId,
          optionLabel,
          overall: asNumber(row.overall ?? row.score, 0.5),
          criteria,
        };
      })
      .filter((o): o is OptionScore => Boolean(o));
  }

  // Flat map shape: { "Option A": 0.7, ... }
  return Object.entries(root)
    .filter(([key]) => key !== "summary" && key !== "options")
    .map(([label, score], index) => ({
      optionId: `opt_${index + 1}`,
      optionLabel: label,
      overall: asNumber(score, 0.5),
      criteria: [],
    }));
}

export function parseAssessmentOutput(content: string): AssessmentFields {
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    const tradeoffs = asTradeoffs(parsed.tradeoffs);
    const scores: AssessmentScores = {
      options: asOptionScores(parsed.scores),
      ...(typeof parsed.scores === "object" &&
      parsed.scores &&
      !Array.isArray(parsed.scores) &&
      typeof (parsed.scores as { summary?: unknown }).summary === "string"
        ? { summary: String((parsed.scores as { summary: string }).summary) }
        : typeof parsed.summary === "string"
          ? { summary: parsed.summary }
          : {}),
    };

    return {
      tradeoffs,
      scores,
      recommendation:
        String(parsed.recommendation ?? "").trim() ||
        "No recommendation provided — Operator judgment required.",
      confidence: asNumber(parsed.confidence, 0.55),
    };
  } catch {
    return {
      tradeoffs: [
        {
          title: "Unstructured assessment output",
          description: content.slice(0, 400) || "Assessment could not be parsed as JSON.",
        },
      ],
      scores: { options: [] },
      recommendation: "Review deliberation manually; assessment output was unstructured.",
      confidence: 0.4,
    };
  }
}

export function buildAssessmentPrompt(input: AssessmentInputContext): string {
  const { decision, specification, deliberation } = input;
  const options = specification.optionsUnderTest
    .map((o) => `- [${o.id}] ${o.label}${o.notes ? ` (${o.notes})` : ""}`)
    .join("\n");
  const constraints = specification.constraints.map((c) => `- ${c}`).join("\n");
  const criteria = specification.successCriteria.map((c) => `- ${c}`).join("\n");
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
    `Success criteria:\n${criteria || "- (none)"}`,
    `Deliberation report ${deliberation.id} (${deliberation.status})`,
    `Synthesis:\n${synthesis}`,
    `Perspectives:\n${perspectives || "- (none)"}`,
    [
      "Produce a non-binding AssessmentReport for the Operator.",
      "Do NOT decide for the Operator. Recommendation is decide-support only.",
      "Respond as JSON with keys:",
      "  tradeoffs: [{ title, description, favors? }]",
      "  scores: { summary?, options: [{ optionId, optionLabel, overall (0-1), criteria: [{ criterion, score (0-1), note? }] }] }",
      "  recommendation: string",
      "  confidence: number 0-1",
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

/** Deliberation domain types and pure helpers (no DB / framework imports). */

import type { CouncilSpecDraft, SeatCharge } from "@/domain/architect";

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

export function parsePerspectiveOutput(content: string): PerspectiveFields {
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    const risksRaw = parsed.risks;
    const risks = Array.isArray(risksRaw)
      ? risksRaw.map((r) => String(r)).filter((r) => r.trim())
      : typeof risksRaw === "string" && risksRaw.trim()
        ? [risksRaw.trim()]
        : [];

    const confidenceRaw = parsed.confidence;
    const confidence =
      typeof confidenceRaw === "number"
        ? clampConfidence(confidenceRaw)
        : clampConfidence(Number(confidenceRaw ?? 0.5));

    return {
      stance: String(parsed.stance ?? "").trim() || "No stance provided.",
      risks,
      recommendation:
        String(parsed.recommendation ?? "").trim() || "No recommendation provided.",
      confidence,
      dissent: String(parsed.dissent ?? "").trim(),
    };
  } catch {
    return {
      stance: "Unstructured seat output.",
      risks: [],
      recommendation: content.slice(0, 500) || "No recommendation provided.",
      confidence: 0.4,
      dissent: "",
    };
  }
}

export function buildSeatPrompt(input: {
  seat: SeatCharge;
  snapshot: DeliberationInputSnapshot;
}): string {
  const { seat, snapshot } = input;
  const options = snapshot.specification.optionsUnderTest
    .map((o) => `- ${o.label}${o.notes ? ` (${o.notes})` : ""}`)
    .join("\n");
  const constraints = snapshot.specification.constraints.map((c) => `- ${c}`).join("\n");
  const criteria = snapshot.specification.successCriteria.map((c) => `- ${c}`).join("\n");
  const assumptions = snapshot.assumptions
    .map((a) => `- [${a.confidence}/${a.status}] ${a.statement}`)
    .join("\n");

  return [
    `Decision: ${snapshot.decision.question}`,
    snapshot.decision.context ? `Context: ${snapshot.decision.context}` : null,
    `Problem framing: ${snapshot.specification.problemFraming}`,
    `Options under test:\n${options || "- (none)"}`,
    `Constraints:\n${constraints || "- (none)"}`,
    `Success criteria:\n${criteria || "- (none)"}`,
    `Assumptions:\n${assumptions || "- (none)"}`,
    `Your seat (${seat.label} / ${seat.seatKey}): ${seat.charge}`,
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

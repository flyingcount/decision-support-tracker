import type { LlmCompletionRequest, LlmCompletionResult, LlmPort } from "@/domain/llm-port";

function seatKeyFromSystem(messages: LlmCompletionRequest["messages"]): string {
  const system = messages.find((m) => m.role === "system")?.content ?? "";
  const match = system.match(/\(([a-z0-9_-]+)\)/i);
  return match?.[1]?.toLowerCase() ?? "seat";
}

function stubPerspective(request: LlmCompletionRequest): Record<string, unknown> {
  const seatKey = seatKeyFromSystem(request.messages);
  const user = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";

  if (user.includes("FORCE_FAIL")) {
    throw new Error("Stub LLM forced failure");
  }

  const templates: Record<
    string,
    { stance: string; risks: string[]; recommendation: string; confidence: number; dissent: string }
  > = {
    advocate: {
      stance: "Favor the strongest option that meets success criteria.",
      risks: ["Overconfidence in upside", "Underestimated transition cost"],
      recommendation: "Advance the leading option with clear success checkpoints.",
      confidence: 0.72,
      dissent: "",
    },
    skeptic: {
      stance: "Challenge optimistic assumptions and hidden costs.",
      risks: ["Demand may not hold", "Constraint violation under stress"],
      recommendation: "Require evidence on the weakest assumption before committing.",
      confidence: 0.68,
      dissent: "Disagree with rushing the leading option without a kill criterion.",
    },
    risk: {
      stance: "Prioritize downside and irreversibility.",
      risks: ["Irreversible capital lock-in", "Operational concentration risk"],
      recommendation: "Prefer the option with reversible steps and explicit mitigations.",
      confidence: 0.7,
      dissent: "",
    },
    pragmatist: {
      stance: "Prefer feasible paths given capacity and constraints.",
      risks: ["Execution bandwidth", "Coordination overhead"],
      recommendation: "Choose the option the Operator can actually staff this quarter.",
      confidence: 0.74,
      dissent: "Reject theoretically optimal paths that exceed capacity.",
    },
  };

  const base = templates[seatKey] ?? {
    stance: `Structured perspective from ${seatKey}.`,
    risks: ["Incomplete information"],
    recommendation: "Weigh tradeoffs against the frozen specification.",
    confidence: 0.55,
    dissent: "",
  };

  return {
    ...base,
    stub: true,
    seatKey,
  };
}

function stubAssessment(request: LlmCompletionRequest): Record<string, unknown> {
  const user = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";

  if (user.includes("FORCE_FAIL")) {
    throw new Error("Stub LLM forced assessment failure");
  }

  const optionMatches = [...user.matchAll(/- \[([^\]]+)\] (.+?)(?: \(|$)/gm)];
  const options =
    optionMatches.length > 0
      ? optionMatches.map((m, index) => ({
          optionId: m[1],
          optionLabel: m[2].trim(),
          overall: Math.max(0.45, 0.82 - index * 0.12),
          criteria: [
            {
              criterion: "Success criteria fit",
              score: Math.max(0.4, 0.8 - index * 0.1),
              note: "Stub score vs stated criteria",
            },
            {
              criterion: "Constraint safety",
              score: Math.max(0.45, 0.78 - index * 0.08),
            },
          ],
        }))
      : [
          {
            optionId: "opt_1",
            optionLabel: "Leading option",
            overall: 0.74,
            criteria: [
              { criterion: "Success criteria fit", score: 0.76 },
              { criterion: "Constraint safety", score: 0.7 },
            ],
          },
          {
            optionId: "opt_2",
            optionLabel: "Alternative option",
            overall: 0.61,
            criteria: [
              { criterion: "Success criteria fit", score: 0.58 },
              { criterion: "Constraint safety", score: 0.72 },
            ],
          },
        ];

  const top = options[0];

  return {
    stub: true,
    tradeoffs: [
      {
        title: "Speed vs reversibility",
        description:
          "Faster options lock capital sooner; slower paths keep optionality but delay learning.",
        favors: top?.optionLabel,
      },
      {
        title: "Capacity vs ambition",
        description:
          "Council seats disagree on whether current capacity can absorb the leading path.",
        favors: options[1]?.optionLabel,
      },
    ],
    scores: {
      summary: "Stub Assessment scores options against success criteria and constraints.",
      options,
    },
    recommendation: `Non-binding: lean toward "${top?.optionLabel ?? "the leading option"}" if the Operator accepts the top risks from deliberation. You decide — Assessment does not create a DecisionRecord.`,
    confidence: 0.69,
  };
}

/** In-process stub adapter — no vendor SDK. */
export class StubLlmAdapter implements LlmPort {
  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    if (request.schemaName === "perspective") {
      return {
        content: JSON.stringify(stubPerspective(request)),
        provider: "stub",
        model: "stub-m3-perspective",
      };
    }

    if (request.schemaName === "assessment") {
      return {
        content: JSON.stringify(stubAssessment(request)),
        provider: "stub",
        model: "stub-m4-assessment",
      };
    }

    const lastUser = [...request.messages].reverse().find((m) => m.role === "user");
    return {
      content: JSON.stringify({
        stub: true,
        echo: lastUser?.content ?? "",
        note: "Stub LLM completion for M1 foundation",
      }),
      provider: "stub",
      model: "stub-m1",
    };
  }
}

export function getLlmPort(): LlmPort {
  return new StubLlmAdapter();
}

import {
  STUB_PROVIDER,
  type LlmCompletionRequest,
  type LlmCompletionResult,
  type LlmPort,
} from "@/domain/llm-port";
import { ASSESSMENT_TARGETS_MARKER } from "@/domain/assessment";

/**
 * In-process stub adapter used when OPENAI_API_KEY is not set.
 * Output is placeholder text so the flow can be exercised end to end; the UI labels it as stub.
 */
export { STUB_PROVIDER };

function seatKeyFromSystem(messages: LlmCompletionRequest["messages"]): string {
  const system = messages.find((m) => m.role === "system")?.content ?? "";
  const match = system.match(/\(([a-z0-9_-]+)\)/i);
  return match?.[1]?.toLowerCase() ?? "seat";
}

function lastUser(request: LlmCompletionRequest): string {
  return [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
}

function stubPerspective(request: LlmCompletionRequest): Record<string, unknown> {
  const seatKey = seatKeyFromSystem(request.messages);
  if (lastUser(request).includes("FORCE_FAIL")) {
    throw new Error("Stub LLM forced failure");
  }

  const templates: Record<
    string,
    { stance: string; risks: string[]; recommendation: string; confidence: number; dissent: string }
  > = {
    advocate: {
      stance: "[Stub] Favor the strongest option that meets the weighted success criteria.",
      risks: ["Overconfidence in upside", "Underestimated transition cost"],
      recommendation: "[Stub] Advance the leading option with clear success checkpoints.",
      confidence: 0.5,
      dissent: "",
    },
    skeptic: {
      stance: "[Stub] Challenge optimistic assumptions and hidden costs.",
      risks: ["Demand may not hold", "Constraint violation under stress"],
      recommendation: "[Stub] Require evidence on the weakest assumption before committing.",
      confidence: 0.5,
      dissent: "[Stub] Disagree with rushing the leading option without a kill criterion.",
    },
    risk: {
      stance: "[Stub] Prioritize downside and irreversibility.",
      risks: ["Irreversible lock-in", "Concentration risk"],
      recommendation: "[Stub] Prefer the option with reversible steps and explicit mitigations.",
      confidence: 0.5,
      dissent: "",
    },
    pragmatist: {
      stance: "[Stub] Prefer feasible paths given capacity and constraints.",
      risks: ["Execution bandwidth", "Coordination overhead"],
      recommendation: "[Stub] Choose the option you can actually staff and fund this quarter.",
      confidence: 0.5,
      dissent: "[Stub] Reject theoretically optimal paths that exceed capacity.",
    },
  };

  return (
    templates[seatKey] ?? {
      stance: `[Stub] Structured perspective from ${seatKey}.`,
      risks: ["Incomplete information"],
      recommendation: "[Stub] Weigh tradeoffs against the frozen specification.",
      confidence: 0.5,
      dissent: "",
    }
  );
}

type Targets = {
  options: Array<{ id: string; label: string }>;
  criteria: Array<{ criterion: string; weight: number }>;
};

function parseTargets(prompt: string): Targets {
  const line = prompt.split("\n").find((l) => l.startsWith(ASSESSMENT_TARGETS_MARKER));
  if (!line) return { options: [], criteria: [] };
  try {
    const parsed = JSON.parse(line.slice(ASSESSMENT_TARGETS_MARKER.length).trim()) as Targets;
    return {
      options: Array.isArray(parsed.options) ? parsed.options : [],
      criteria: Array.isArray(parsed.criteria) ? parsed.criteria : [],
    };
  } catch {
    return { options: [], criteria: [] };
  }
}

function stubAssessment(request: LlmCompletionRequest): Record<string, unknown> {
  const user = lastUser(request);
  if (user.includes("FORCE_FAIL")) {
    throw new Error("Stub LLM forced assessment failure");
  }
  const targets = parseTargets(user);

  // Neutral placeholder scores: the stub does not pretend to rank options.
  return {
    summary:
      "Stub assessment — no AI provider is configured, so every option gets a neutral 0.50 on every criterion. Set OPENAI_API_KEY for a real assessment.",
    tradeoffs: [
      {
        title: "[Stub] Speed vs reversibility",
        description: "Placeholder tradeoff. A real assessor would name the tradeoffs that separate your options.",
        favorsOptionId: null,
      },
    ],
    optionScores: targets.options.map((o) => ({
      optionId: o.id,
      criteria: targets.criteria.map((c) => ({
        criterion: c.criterion,
        score: 0.5,
        rationale: "Stub placeholder score.",
      })),
    })),
    recommendation:
      "Stub assessment: no recommendation. Options are not ranked. Use the council perspectives and your own judgment, or configure OPENAI_API_KEY.",
    confidence: 0.5,
  };
}

/** In-process stub adapter — no vendor SDK. */
export class StubLlmAdapter implements LlmPort {
  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    if (request.schemaName === "perspective") {
      return {
        content: JSON.stringify(stubPerspective(request)),
        provider: STUB_PROVIDER,
        model: "stub-perspective",
      };
    }

    if (request.schemaName === "assessment") {
      return {
        content: JSON.stringify(stubAssessment(request)),
        provider: STUB_PROVIDER,
        model: "stub-assessment",
      };
    }

    return {
      content: JSON.stringify({
        stub: true,
        echo: lastUser(request),
        note: "Stub LLM completion",
      }),
      provider: STUB_PROVIDER,
      model: "stub",
    };
  }
}

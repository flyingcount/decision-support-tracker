import type { LlmCompletionRequest, LlmCompletionResult, LlmPort } from "@/domain/llm-port";

/** In-process stub adapter — no vendor SDK. */
export class StubLlmAdapter implements LlmPort {
  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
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

/**
 * LLM Port — domain-facing abstraction.
 * Domain/application code must depend on this interface only.
 * Vendor SDKs belong in infrastructure adapters.
 */

export type LlmMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type LlmCompletionRequest = {
  messages: LlmMessage[];
  /** Logical name of the expected output (e.g. "perspective", "assessment"). */
  schemaName?: string;
  /**
   * JSON Schema the response must satisfy. Adapters that support structured outputs
   * (OpenAI json_schema, strict mode) enforce it; callers still validate the result.
   */
  responseSchema?: { name: string; schema: Record<string, unknown> };
  /** Sampling temperature, 0–2. Adapters may ignore it. */
  temperature?: number;
};

export type LlmCompletionResult = {
  content: string;
  provider: string;
  model: string;
};

/** Provider name the stub adapter reports; used to label placeholder output in the UI. */
export const STUB_PROVIDER = "stub";

/** Provider recorded in a stored raw LLM output ({ provider, model, content }), if any. */
export function providerOf(rawOutput: unknown): string | null {
  if (!rawOutput || typeof rawOutput !== "object") return null;
  const provider = (rawOutput as { provider?: unknown }).provider;
  return typeof provider === "string" ? provider : null;
}

export type LlmPort = {
  complete(request: LlmCompletionRequest): Promise<LlmCompletionResult>;
};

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
  /** Optional structured-output hint for later seats. */
  schemaName?: string;
};

export type LlmCompletionResult = {
  content: string;
  provider: string;
  model: string;
};

export type LlmPort = {
  complete(request: LlmCompletionRequest): Promise<LlmCompletionResult>;
};

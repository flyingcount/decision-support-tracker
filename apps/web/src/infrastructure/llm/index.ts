import type { LlmPort } from "@/domain/llm-port";
import { OpenAIAdapter } from "@/infrastructure/llm/openai-adapter";
import { STUB_PROVIDER, StubLlmAdapter } from "@/infrastructure/llm/stub-llm";

export { STUB_PROVIDER };

type Env = Record<string, string | undefined>;

/** True when a real LLM provider is configured. */
export function isRealLlmConfigured(env: Env = process.env): boolean {
  return Boolean(env.OPENAI_API_KEY?.trim());
}

/**
 * Select the LLM adapter: OpenAI when OPENAI_API_KEY is set, otherwise the stub.
 * OPENAI_MODEL and OPENAI_BASE_URL are optional overrides.
 */
export function getLlmPort(env: Env = process.env): LlmPort {
  if (isRealLlmConfigured(env)) {
    return new OpenAIAdapter({
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL,
      baseUrl: env.OPENAI_BASE_URL,
    });
  }
  return new StubLlmAdapter();
}

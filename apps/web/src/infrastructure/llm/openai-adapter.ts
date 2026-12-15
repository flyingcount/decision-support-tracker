import type {
  LlmCompletionRequest,
  LlmCompletionResult,
  LlmMessage,
  LlmPort,
} from "@/domain/llm-port";

export type OpenAIAdapterOptions = {
  apiKey?: string;
  model?: string;
  /** OpenAI-compatible API root, e.g. https://api.openai.com/v1 */
  baseUrl?: string;
  /** Request timeout in ms (default 60s). */
  timeoutMs?: number;
  /** Injected for tests; defaults to global fetch. */
  fetchImpl?: typeof fetch;
};

type ChatCompletionResponse = {
  model?: string;
  choices?: Array<{
    finish_reason?: string;
    message?: { content?: string | null; refusal?: string | null };
  }>;
  error?: { message?: string };
};

export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";

/**
 * Infrastructure adapter: OpenAI Chat Completions → LlmPort.
 * Uses structured outputs (json_schema, strict) when the request carries a responseSchema.
 * Domain / application code must depend on LlmPort only.
 */
export class OpenAIAdapter implements LlmPort {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAIAdapterOptions = {}) {
    const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
    if (!apiKey?.trim()) {
      throw new Error("OpenAIAdapter requires OPENAI_API_KEY (or options.apiKey)");
    }

    this.apiKey = apiKey.trim();
    this.model =
      options.model?.trim() || process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
    this.baseUrl = (
      options.baseUrl?.trim() ||
      process.env.OPENAI_BASE_URL?.trim() ||
      "https://api.openai.com/v1"
    ).replace(/\/$/, "");
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  buildRequestBody(request: LlmCompletionRequest): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: this.model,
      messages: request.messages.map(toOpenAIMessage),
    };
    if (typeof request.temperature === "number") {
      body.temperature = request.temperature;
    }
    if (request.responseSchema) {
      body.response_format = {
        type: "json_schema",
        json_schema: {
          name: request.responseSchema.name,
          strict: true,
          schema: request.responseSchema.schema,
        },
      };
    } else if (request.schemaName) {
      body.response_format = { type: "json_object" };
    }
    return body;
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    if (!request.messages.length) {
      throw new Error("OpenAIAdapter.complete requires at least one message");
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(this.buildRequestBody(request)),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`OpenAI request failed: ${message}`);
    }

    const payload = (await response.json().catch(() => null)) as ChatCompletionResponse | null;

    if (!response.ok) {
      const detail =
        payload?.error?.message?.trim() ||
        `HTTP ${response.status} ${response.statusText}`.trim();
      throw new Error(`OpenAI chat completion failed: ${detail}`);
    }

    const choice = payload?.choices?.[0];
    const refusal = choice?.message?.refusal?.trim();
    if (refusal) {
      throw new Error(`OpenAI refused the request: ${refusal}`);
    }
    if (choice?.finish_reason === "length") {
      throw new Error("OpenAI response was truncated (max tokens reached)");
    }

    const content = choice?.message?.content?.trim() ?? "";
    if (!content) {
      throw new Error("OpenAI chat completion returned empty content");
    }

    return {
      content,
      provider: "openai",
      model: payload?.model?.trim() || this.model,
    };
  }
}

function toOpenAIMessage(message: LlmMessage): { role: LlmMessage["role"]; content: string } {
  return {
    role: message.role,
    content: message.content,
  };
}

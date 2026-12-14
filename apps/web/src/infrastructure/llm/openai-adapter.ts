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
};

type ChatCompletionResponse = {
  model?: string;
  choices?: Array<{
    message?: { content?: string | null };
  }>;
  error?: { message?: string };
};

/**
 * Infrastructure adapter: OpenAI Chat Completions → LlmPort.
 * Domain / application code must depend on LlmPort only.
 */
export class OpenAIAdapter implements LlmPort {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;

  constructor(options: OpenAIAdapterOptions = {}) {
    const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
    if (!apiKey?.trim()) {
      throw new Error("OpenAIAdapter requires OPENAI_API_KEY (or options.apiKey)");
    }

    this.apiKey = apiKey.trim();
    this.model =
      options.model?.trim() ||
      process.env.OPENAI_MODEL?.trim() ||
      "gpt-4o-mini";
    this.baseUrl = (
      options.baseUrl?.trim() ||
      process.env.OPENAI_BASE_URL?.trim() ||
      "https://api.openai.com/v1"
    ).replace(/\/$/, "");
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    if (!request.messages.length) {
      throw new Error("OpenAIAdapter.complete requires at least one message");
    }

    const body: Record<string, unknown> = {
      model: this.model,
      messages: request.messages.map(toOpenAIMessage),
    };

    // schemaName is a structured-output hint — force JSON object responses.
    if (request.schemaName) {
      body.response_format = { type: "json_object" };
    }

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const payload = (await response.json().catch(() => null)) as ChatCompletionResponse | null;

    if (!response.ok) {
      const detail =
        payload?.error?.message?.trim() ||
        `HTTP ${response.status} ${response.statusText}`.trim();
      throw new Error(`OpenAI chat completion failed: ${detail}`);
    }

    const content = payload?.choices?.[0]?.message?.content?.trim() ?? "";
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

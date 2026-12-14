import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAssessmentPrompt, parseAssessmentOutput, assessmentJsonSchema } from "@/domain/assessment";
import {
  buildSeatPrompt,
  buildSeatSystemPrompt,
  parsePerspectiveOutput,
  perspectiveJsonSchema,
} from "@/domain/deliberation";
import { STUB_PROVIDER, providerOf } from "@/domain/llm-port";
import { getLlmPort, isRealLlmConfigured } from "@/infrastructure/llm";
import { OpenAIAdapter } from "@/infrastructure/llm/openai-adapter";
import { StubLlmAdapter } from "@/infrastructure/llm/stub-llm";
import { sampleSnapshot, sampleSpec } from "./fixtures";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function completion(content: string, extra: Record<string, unknown> = {}) {
  return jsonResponse({
    model: "gpt-test-2026",
    choices: [{ finish_reason: "stop", message: { content, ...extra } }],
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getLlmPort", () => {
  it("uses the stub without OPENAI_API_KEY", () => {
    expect(getLlmPort({})).toBeInstanceOf(StubLlmAdapter);
    expect(getLlmPort({ OPENAI_API_KEY: "   " })).toBeInstanceOf(StubLlmAdapter);
    expect(isRealLlmConfigured({})).toBe(false);
  });

  it("uses OpenAI when OPENAI_API_KEY is set", () => {
    expect(getLlmPort({ OPENAI_API_KEY: "sk-test" })).toBeInstanceOf(OpenAIAdapter);
    expect(isRealLlmConfigured({ OPENAI_API_KEY: "sk-test" })).toBe(true);
  });
});

describe("OpenAIAdapter (mocked HTTP)", () => {
  it("sends a strict json_schema structured-output request", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      completion(JSON.stringify({ ok: true })),
    );
    const adapter = new OpenAIAdapter({
      apiKey: "sk-test",
      model: "gpt-test",
      baseUrl: "https://llm.example/v1/",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const result = await adapter.complete({
      messages: [
        { role: "system", content: "sys" },
        { role: "user", content: "hi" },
      ],
      schemaName: "perspective",
      responseSchema: perspectiveJsonSchema,
      temperature: 0.7,
    });

    expect(result).toEqual({ content: '{"ok":true}', provider: "openai", model: "gpt-test-2026" });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://llm.example/v1/chat/completions");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe("gpt-test");
    expect(body.temperature).toBe(0.7);
    expect(body.response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "council_perspective", strict: true, schema: perspectiveJsonSchema.schema },
    });
  });

  it("falls back to json_object when only schemaName is given", () => {
    const adapter = new OpenAIAdapter({ apiKey: "k" });
    const body = adapter.buildRequestBody({
      messages: [{ role: "user", content: "x" }],
      schemaName: "fake",
    });
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("works through the global fetch too", async () => {
    const fetchMock = vi.fn(async () => completion("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new OpenAIAdapter({ apiKey: "k" });
    await adapter.complete({ messages: [{ role: "user", content: "x" }] });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("surfaces API errors, refusals, truncation and empty content", async () => {
    const make = (response: Response) =>
      new OpenAIAdapter({ apiKey: "k", fetchImpl: (async () => response) as unknown as typeof fetch });
    const req = { messages: [{ role: "user" as const, content: "x" }] };

    await expect(
      make(jsonResponse({ error: { message: "Invalid API key" } }, 401)).complete(req),
    ).rejects.toThrow("OpenAI chat completion failed: Invalid API key");
    await expect(make(completion("", { refusal: "I can't help" })).complete(req)).rejects.toThrow(
      /refused/,
    );
    await expect(
      make(
        jsonResponse({ choices: [{ finish_reason: "length", message: { content: "{" } }] }),
      ).complete(req),
    ).rejects.toThrow(/truncated/);
    await expect(make(completion("   ")).complete(req)).rejects.toThrow(/empty content/);
  });

  it("wraps network failures", async () => {
    const adapter = new OpenAIAdapter({
      apiKey: "k",
      fetchImpl: (async () => {
        throw new Error("ECONNRESET");
      }) as unknown as typeof fetch,
    });
    await expect(adapter.complete({ messages: [{ role: "user", content: "x" }] })).rejects.toThrow(
      "OpenAI request failed: ECONNRESET",
    );
  });

  it("requires an API key", () => {
    const saved = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
      expect(() => new OpenAIAdapter()).toThrow(/OPENAI_API_KEY/);
    } finally {
      if (saved !== undefined) process.env.OPENAI_API_KEY = saved;
    }
  });

  it("end to end: mocked structured outputs validate and produce weighted scores", async () => {
    const spec = sampleSpec();
    const assessment = {
      summary: "s",
      tradeoffs: [],
      optionScores: spec.optionsUnderTest.map((o, i) => ({
        optionId: o.id,
        criteria: spec.successCriteria.map((criterion) => ({
          criterion,
          score: [0.2, 0.9, 0.6][i],
          rationale: "because",
        })),
      })),
      recommendation: "Lean to option 2",
      confidence: 0.6,
    };
    const adapter = new OpenAIAdapter({
      apiKey: "k",
      fetchImpl: (async () => completion(JSON.stringify(assessment))) as unknown as typeof fetch,
    });
    const result = await adapter.complete({
      messages: [
        {
          role: "user",
          content: buildAssessmentPrompt({
            decision: { id: "d", question: "q", context: "" },
            specification: spec,
            deliberation: { id: "r", status: "completed", synthesis: null, perspectives: [] },
          }),
        },
      ],
      schemaName: "assessment",
      responseSchema: assessmentJsonSchema,
    });
    const fields = parseAssessmentOutput(result.content, spec, {
      provider: result.provider,
      model: result.model,
    });
    expect(fields.scores.options.find((o) => o.rank === 1)?.optionLabel).toBe("Keep project billing");
    expect(fields.scores.generatedBy?.provider).toBe("openai");
  });
});

describe("StubLlmAdapter", () => {
  const stub = new StubLlmAdapter();
  const snapshot = sampleSnapshot();

  it("produces schema-valid perspectives for each seat, labelled as stub", async () => {
    for (const seat of snapshot.specification.seatCharges) {
      const result = await stub.complete({
        messages: [
          { role: "system", content: buildSeatSystemPrompt(seat) },
          { role: "user", content: buildSeatPrompt({ seat, snapshot }) },
        ],
        schemaName: "perspective",
      });
      expect(result.provider).toBe(STUB_PROVIDER);
      expect(parsePerspectiveOutput(result.content).stance).toMatch(/^\[Stub\]/);
    }
  });

  it("produces neutral, non-ranking assessment scores for every option and criterion", async () => {
    const spec = sampleSpec();
    const result = await stub.complete({
      messages: [
        {
          role: "user",
          content: buildAssessmentPrompt({
            decision: { id: "d", question: "q", context: "" },
            specification: spec,
            deliberation: { id: "r", status: "completed", synthesis: null, perspectives: [] },
          }),
        },
      ],
      schemaName: "assessment",
    });
    const fields = parseAssessmentOutput(result.content, spec, {
      provider: result.provider,
      model: result.model,
    });
    expect(fields.scores.options).toHaveLength(3);
    expect(new Set(fields.scores.options.map((o) => o.overall))).toEqual(new Set([0.5]));
    expect(fields.scores.options.flatMap((o) => o.criteria).every((c) => !c.note?.includes("Not scored"))).toBe(true);
    expect(fields.recommendation).toMatch(/Stub/);
  });

  it("supports a forced failure for testing", async () => {
    await expect(
      stub.complete({ messages: [{ role: "user", content: "FORCE_FAIL" }], schemaName: "perspective" }),
    ).rejects.toThrow(/forced/);
  });
});

describe("providerOf", () => {
  it("reads the provider from stored raw output", () => {
    expect(providerOf({ provider: "stub", model: "m" })).toBe("stub");
    expect(providerOf(null)).toBeNull();
    expect(providerOf({ provider: 3 })).toBeNull();
  });
});

/**
 * Integration tests: run the full decision spine against an isolated database.
 *
 * Requires TEST_DATABASE_URL (never DATABASE_URL, so the production database can't be hit by
 * accident). Locally: a throwaway Neon branch or a local Postgres. In CI: a Postgres service
 * container. Migrations are applied first.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { runMigrations, verifySchema } from "@/db/migrator";
import { decisionRecords, decisions, operators } from "@/db/schema";
import { DEFAULT_SEAT_CHARGES, type CouncilSpecDraft } from "@/domain/architect";
import { STUB_PROVIDER, providerOf } from "@/domain/llm-port";
import { addDaysIso, todayIso } from "@/domain/review-schedule";
import { completeArchitectInterview, createAssumption } from "@/lib/architect";
import { getLatestAssessmentForDecision, startAssessment } from "@/lib/assessment";
import { createDecision } from "@/lib/decisions";
import { startDeliberation } from "@/lib/deliberation";
import {
  completeOutcomeReview,
  getCalibrationSummaryForOperator,
  listDueReviewsForOperator,
  listRecentLessonsForOperator,
} from "@/lib/learning";
import { createDecisionRecord, getDecisionRecordForOperator } from "@/lib/record";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

const spec: CouncilSpecDraft = {
  problemFraming: "Retainers or project billing for the consultancy?",
  optionsUnderTest: [
    { id: "opt_1", label: "Move to retainers" },
    { id: "opt_2", label: "Keep project billing" },
  ],
  constraints: ["Max 45 hours a week"],
  successCriteria: ["Predictable income", "Deep work time"],
  criterionWeights: { "Predictable income": 5, "Deep work time": 1 },
  seatCharges: DEFAULT_SEAT_CHARGES.map((s) => ({ ...s })),
};

describe.skipIf(!TEST_DATABASE_URL)("decision spine (integration)", () => {
  let operatorId = "";
  const createdDecisionIds: string[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    delete process.env.OPENAI_API_KEY;

    await runMigrations({ connectionString: TEST_DATABASE_URL! });
    // Idempotent: a second run applies nothing.
    const again = await runMigrations({ connectionString: TEST_DATABASE_URL! });
    expect(again.applied).toEqual([]);

    const [op] = await getDb()
      .insert(operators)
      .values({
        email: `it-${crypto.randomUUID()}@example.test`,
        displayName: "Integration",
        passwordHash: "not-a-real-hash",
      })
      .returning();
    operatorId = op.id;
  });

  afterAll(async () => {
    try {
      const db = getDb();
      if (createdDecisionIds.length) {
        await db.delete(decisions).where(inArray(decisions.id, createdDecisionIds));
      }
      if (operatorId) await db.delete(operators).where(eq(operators.id, operatorId));
    } finally {
      await closeDb();
      process.env = savedEnv;
      vi.unstubAllGlobals();
    }
  });

  it("schema verifies after migration", async () => {
    const result = await verifySchema({ connectionString: TEST_DATABASE_URL! });
    expect(result).toMatchObject({ ok: true, pending: [], missingColumns: [], immutabilityTrigger: true });
  });

  async function newSpecifiedDecision(question: string) {
    const decision = await createDecision({ operatorId, question, context: "Solo consultancy" });
    createdDecisionIds.push(decision.id);
    const saved = await completeArchitectInterview({ decisionId: decision.id, operatorId, draft: spec });
    expect(saved.draft.criterionWeights).toEqual({ "Predictable income": 5, "Deep work time": 1 });
    return decision;
  }

  it("runs specify → deliberate → assess → record → review with the stub, capturing calibration", async () => {
    const decision = await newSpecifiedDecision("Retainers? (stub path)");
    await createAssumption({ decisionId: decision.id, operatorId, statement: "Top clients accept retainers", confidence: "medium" });
    await createAssumption({ decisionId: decision.id, operatorId, statement: "Pipeline stays full", confidence: "low" });

    const { report } = await startDeliberation({ decisionId: decision.id, operatorId });
    expect(report.status).toBe("completed");
    expect(report.perspectives).toHaveLength(4);
    expect(report.perspectives.every((p) => providerOf(p.rawOutput) === STUB_PROVIDER)).toBe(true);

    const { report: assessment } = await startAssessment({ decisionId: decision.id, operatorId });
    expect(assessment.status).toBe("completed");
    expect(assessment.scores.method).toBe("weighted_average");
    expect(assessment.scores.generatedBy?.provider).toBe(STUB_PROVIDER);
    expect(assessment.scores.weights).toEqual({ "Predictable income": 5, "Deep work time": 1 });
    expect(assessment.readyToDecide).toBe(true);

    const today = todayIso();
    const reviewDueAt = addDaysIso(today, 30);
    const body = {
      chosenOptions: [{ id: "opt_1", label: "Move to retainers" }],
      rationale: "Income stability matters most",
      expectedOutcome: "Monthly income varies < 20% by June",
      confidencePct: 70,
      preMortem: "Clients refuse to commit",
      reviewDueAt,
    };
    await expect(
      createDecisionRecord({ decisionId: decision.id, operatorId, body: { ...body, expectedOutcome: "" } }),
    ).rejects.toThrow(/Expected outcome/);

    const { record, decisionStatus } = await createDecisionRecord({ decisionId: decision.id, operatorId, body });
    expect(decisionStatus).toBe("decided");
    expect(record).toMatchObject({
      expectedOutcome: body.expectedOutcome,
      confidencePct: 70,
      preMortem: body.preMortem,
      reviewDueAt,
    });
    expect(record.keyAssumptions.map((a) => a.statement)).toEqual([
      "Top clients accept retainers",
      "Pipeline stays full",
    ]);

    // Immutability trigger covers the calibration fields.
    const db = getDb();
    await expect(
      db.update(decisionRecords).set({ expectedOutcome: "edited" }).where(eq(decisionRecords.id, record.id)),
    ).rejects.toThrow();
    await expect(
      db.update(decisionRecords).set({ reviewDueAt: addDaysIso(today, 60) }).where(eq(decisionRecords.id, record.id)),
    ).rejects.toThrow();
    await expect(
      db.update(decisionRecords).set({ rationale: "edited" }).where(eq(decisionRecords.id, record.id)),
    ).rejects.toThrow();
    const reread = await getDecisionRecordForOperator(decision.id, operatorId);
    expect(reread?.expectedOutcome).toBe(body.expectedOutcome);

    // Due-for-review list.
    const upcoming = await listDueReviewsForOperator(operatorId, { today, includeUpcoming: true });
    expect(upcoming.find((d) => d.decisionId === decision.id)?.state).toBe("upcoming");
    const later = await listDueReviewsForOperator(operatorId, { today: addDaysIso(today, 31) });
    expect(later.find((d) => d.decisionId === decision.id)).toMatchObject({ state: "overdue", daysUntil: -1 });

    // Outcome review with comparison.
    await expect(
      completeOutcomeReview({ decisionId: decision.id, operatorId, body: { verdict: "Income steadied" } }),
    ).rejects.toThrow(/prediction/);
    const review = await completeOutcomeReview({
      decisionId: decision.id,
      operatorId,
      body: {
        verdict: "Income steadied by May",
        notes: "Two clients signed",
        resultVsExpectation: "better",
        lesson: "Ask for retainers earlier",
      },
    });
    expect(review.decisionStatus).toBe("reviewed");
    expect(review.review.resultVsExpectation).toBe("better");

    const after = await listDueReviewsForOperator(operatorId, { today: addDaysIso(today, 31) });
    expect(after.find((d) => d.decisionId === decision.id)).toBeUndefined();

    const lessons = await listRecentLessonsForOperator(operatorId);
    expect(lessons[0]).toMatchObject({ body: "Ask for retainers earlier", decisionId: decision.id });
    const excluded = await listRecentLessonsForOperator(operatorId, { excludeDecisionId: decision.id });
    expect(excluded.find((l) => l.decisionId === decision.id)).toBeUndefined();

    const calibration = await getCalibrationSummaryForOperator(operatorId);
    expect(calibration).toMatchObject({ reviewed: 1, better: 1, averageConfidencePct: 70, metOrBeatPct: 100 });
  });

  it("uses the OpenAI adapter (mocked HTTP) when OPENAI_API_KEY is set, with scores traced to weights", async () => {
    const decision = await newSpecifiedDecision("Retainers? (OpenAI path)");

    const realFetch = globalThis.fetch;
    const llmCalls: Array<{ schema: string; system: string }> = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.startsWith("https://llm.test/v1/")) return realFetch(input, init); // DB traffic (Neon HTTP)
      const body = JSON.parse(String(init?.body));
      const schema = body.response_format.json_schema.name as string;
      llmCalls.push({ schema, system: body.messages[0].content });
      const content =
        schema === "council_perspective"
          ? {
              stance: `Seat view ${llmCalls.length}`,
              risks: ["Specific risk"],
              recommendation: "Pilot with one client",
              confidence: 0.6,
              dissent: "",
            }
          : {
              summary: "Retainers win on income.",
              tradeoffs: [{ title: "Income vs flexibility", description: "d", favorsOptionId: "opt_1" }],
              optionScores: [
                { optionId: "opt_1", criteria: [
                  { criterion: "Predictable income", score: 0.9, rationale: "r" },
                  { criterion: "Deep work time", score: 0.3, rationale: "r" },
                ] },
                { optionId: "opt_2", criteria: [
                  { criterion: "Predictable income", score: 0.4, rationale: "r" },
                  { criterion: "Deep work time", score: 0.9, rationale: "r" },
                ] },
              ],
              recommendation: "Lean towards retainers.",
              confidence: 0.65,
            };
      return new Response(
        JSON.stringify({ model: "gpt-mock", choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    process.env.OPENAI_API_KEY = "sk-test-not-real";
    process.env.OPENAI_BASE_URL = "https://llm.test/v1";

    try {
      const { report } = await startDeliberation({ decisionId: decision.id, operatorId });
      expect(report.status).toBe("completed");
      expect(report.perspectives.every((p) => providerOf(p.rawOutput) === "openai")).toBe(true);
      const seatSystems = llmCalls.filter((c) => c.schema === "council_perspective").map((c) => c.system);
      expect(new Set(seatSystems).size).toBe(4);

      await startAssessment({ decisionId: decision.id, operatorId });
      const assessment = await getLatestAssessmentForDecision(decision.id, operatorId);
      expect(assessment?.status).toBe("completed");
      const byId = Object.fromEntries(assessment!.scores.options.map((o) => [o.optionId, o]));
      expect(byId.opt_1.overall).toBeCloseTo((5 * 0.9 + 1 * 0.3) / 6, 3);
      expect(byId.opt_2.overall).toBeCloseTo((5 * 0.4 + 1 * 0.9) / 6, 3);
      expect(byId.opt_1.rank).toBe(1);
      expect(byId.opt_1.criteria[0]).toMatchObject({ weight: 5 });
      expect(assessment!.scores.generatedBy).toEqual({ provider: "openai", model: "gpt-mock" });
      expect(assessment!.tradeoffs[0].favors).toBe("Move to retainers");
    } finally {
      delete process.env.OPENAI_API_KEY;
      delete process.env.OPENAI_BASE_URL;
      vi.unstubAllGlobals();
    }
  });
});

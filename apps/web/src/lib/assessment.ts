import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  assessmentReports,
  decisions,
  deliberationReports,
  perspectives,
} from "@/db/schema";
import {
  assessmentJsonSchema,
  buildAssessmentPrompt,
  isReadyToDecide,
  parseAssessmentOutput,
  type AssessmentFields,
  type AssessmentGeneratedBy,
  type AssessmentScores,
  type AssessmentTradeoff,
} from "@/domain/assessment";
import type { DeliberationSynthesis, PerspectiveFields } from "@/domain/deliberation";
import { enqueueJob } from "@/infrastructure/jobs/outbox";
import { getSpecificationForOperator, rowToDraft } from "@/lib/architect";
import { getDecisionForOperator } from "@/lib/decisions";

export type AssessmentReportView = {
  id: string;
  decisionId: string;
  deliberationReportId: string | null;
  status: string;
  tradeoffs: AssessmentTradeoff[];
  scores: AssessmentScores;
  recommendation: string | null;
  confidence: number | null;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  /** True when Decision is assessing and this report completed — Operator may Record (M5). */
  readyToDecide: boolean;
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v)).filter((s) => s.trim());
}

function asConfidence(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function asTradeoffs(value: unknown): AssessmentTradeoff[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const title = String(row.title ?? "").trim() || "Tradeoff";
      const description = String(row.description ?? "").trim() || title;
      const favors = String(row.favors ?? "").trim();
      return {
        title,
        description,
        ...(favors ? { favors } : {}),
      };
    })
    .filter((t): t is AssessmentTradeoff => Boolean(t));
}

function asScores(value: unknown): AssessmentScores {
  if (!value || typeof value !== "object") return { options: [] };
  const root = value as Record<string, unknown>;
  const optionsRaw = Array.isArray(root.options) ? root.options : [];
  const options = optionsRaw
    .map((item, index) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const criteriaRaw = Array.isArray(row.criteria) ? row.criteria : [];
      return {
        optionId: String(row.optionId ?? `opt_${index + 1}`),
        optionLabel: String(row.optionLabel ?? row.label ?? `Option ${index + 1}`),
        overall: asConfidence(row.overall) ?? 0.5,
        ...(asConfidence(row.rank) !== null ? { rank: asConfidence(row.rank) as number } : {}),
        criteria: criteriaRaw
          .map((c) => {
            if (!c || typeof c !== "object") return null;
            const crit = c as Record<string, unknown>;
            const criterion = String(crit.criterion ?? "").trim();
            if (!criterion) return null;
            const weight = asConfidence(crit.weight);
            const contribution = asConfidence(crit.contribution);
            return {
              criterion,
              score: asConfidence(crit.score) ?? 0.5,
              ...(weight !== null ? { weight } : {}),
              ...(contribution !== null ? { contribution } : {}),
              ...(String(crit.note ?? "").trim()
                ? { note: String(crit.note).trim() }
                : {}),
            };
          })
          .filter((c): c is NonNullable<typeof c> => Boolean(c)),
      };
    })
    .filter((o): o is NonNullable<typeof o> => Boolean(o));

  const generatedBy = asGeneratedBy(root.generatedBy);
  const weights =
    root.weights && typeof root.weights === "object" && !Array.isArray(root.weights)
      ? Object.fromEntries(
          Object.entries(root.weights as Record<string, unknown>)
            .map(([k, v]) => [k, Number(v)] as const)
            .filter(([, v]) => Number.isFinite(v)),
        )
      : undefined;
  return {
    options,
    ...(typeof root.summary === "string" ? { summary: root.summary } : {}),
    ...(root.method === "weighted_average" ? { method: "weighted_average" as const } : {}),
    ...(weights ? { weights } : {}),
    ...(generatedBy ? { generatedBy } : {}),
  };
}

function asGeneratedBy(value: unknown): AssessmentGeneratedBy | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const provider = String(row.provider ?? "").trim();
  if (!provider) return null;
  return { provider, model: String(row.model ?? "") };
}

function asSynthesis(value: unknown): DeliberationSynthesis | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<DeliberationSynthesis>;
  return {
    summary: String(row.summary ?? ""),
    pointsOfAgreement: asStringArray(row.pointsOfAgreement),
    pointsOfTension: asStringArray(row.pointsOfTension),
    openQuestions: asStringArray(row.openQuestions),
  };
}

function mapReport(
  row: typeof assessmentReports.$inferSelect,
  decisionStatus: string,
): AssessmentReportView {
  return {
    id: row.id,
    decisionId: row.decisionId,
    deliberationReportId: row.deliberationReportId,
    status: row.status,
    tradeoffs: asTradeoffs(row.tradeoffs),
    scores: asScores(row.scores),
    recommendation: row.recommendation,
    confidence: asConfidence(row.confidence),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    completedAt: row.completedAt,
    readyToDecide: isReadyToDecide({
      decisionStatus,
      assessmentStatus: row.status,
    }),
  };
}

async function loadReportView(
  reportId: string,
  decisionStatus: string,
): Promise<AssessmentReportView | null> {
  const db = getDb();
  const [report] = await db
    .select()
    .from(assessmentReports)
    .where(eq(assessmentReports.id, reportId))
    .limit(1);
  if (!report) return null;
  return mapReport(report, decisionStatus);
}

export async function getAssessmentReportForOperator(
  reportId: string,
  operatorId: string,
): Promise<AssessmentReportView | null> {
  const db = getDb();
  const [report] = await db
    .select({
      id: assessmentReports.id,
      decisionId: assessmentReports.decisionId,
    })
    .from(assessmentReports)
    .where(eq(assessmentReports.id, reportId))
    .limit(1);
  if (!report) return null;

  const decision = await getDecisionForOperator(report.decisionId, operatorId);
  if (!decision) return null;

  return loadReportView(reportId, decision.status);
}

export async function getLatestAssessmentForDecision(
  decisionId: string,
  operatorId: string,
): Promise<AssessmentReportView | null> {
  const decision = await getDecisionForOperator(decisionId, operatorId);
  if (!decision) return null;

  const db = getDb();
  const [latest] = await db
    .select({ id: assessmentReports.id })
    .from(assessmentReports)
    .where(eq(assessmentReports.decisionId, decisionId))
    .orderBy(desc(assessmentReports.createdAt))
    .limit(1);

  if (!latest) return null;
  return loadReportView(latest.id, decision.status);
}

export async function startAssessment(input: {
  decisionId: string;
  operatorId: string;
  /** Process assessment job in-process immediately (default true for MVP). */
  processNow?: boolean;
}): Promise<{
  report: AssessmentReportView;
  accepted: true;
  decisionStatus: string;
}> {
  const bundle = await getSpecificationForOperator(input.decisionId, input.operatorId);
  if (!bundle?.specification) {
    throw new Error("Council Specification is required before assessment");
  }

  const allowed = new Set(["deliberating", "assessing"]);
  if (!allowed.has(bundle.decision.status)) {
    throw new Error(`Cannot start assessment from status ${bundle.decision.status}`);
  }

  const db = getDb();

  const [running] = await db
    .select({ id: assessmentReports.id })
    .from(assessmentReports)
    .where(
      and(
        eq(assessmentReports.decisionId, input.decisionId),
        eq(assessmentReports.status, "running"),
      ),
    )
    .limit(1);
  if (running) {
    throw new Error("An assessment is already running for this Decision");
  }

  const [deliberation] = await db
    .select()
    .from(deliberationReports)
    .where(eq(deliberationReports.decisionId, input.decisionId))
    .orderBy(desc(deliberationReports.createdAt))
    .limit(1);

  if (!deliberation) {
    throw new Error("DeliberationReport is required before assessment");
  }
  if (deliberation.status === "running" || deliberation.status === "pending") {
    throw new Error("Wait for DeliberationReport to finish before assessment");
  }
  // completed or failed both allowed — failure does not block Assessment path.

  const [report] = await db
    .insert(assessmentReports)
    .values({
      decisionId: input.decisionId,
      deliberationReportId: deliberation.id,
      status: "running",
      tradeoffs: [],
      scores: {},
      recommendation: null,
      confidence: null,
    })
    .returning();

  await db
    .update(decisions)
    .set({ status: "assessing", updatedAt: new Date() })
    .where(
      and(eq(decisions.id, input.decisionId), eq(decisions.operatorId, input.operatorId)),
    );

  await enqueueJob("assessment_run", {
    assessmentId: report.id,
    decisionId: input.decisionId,
    deliberationReportId: deliberation.id,
  });

  if (input.processNow !== false) {
    const { processOutbox } = await import("@/infrastructure/jobs/outbox");
    await processOutbox(5);
  }

  const view = await loadReportView(report.id, "assessing");
  if (!view) throw new Error("Assessment report missing after create");

  return {
    report: view,
    accepted: true,
    decisionStatus: "assessing",
  };
}

export async function completeAssessmentReport(
  assessmentId: string,
  fields: AssessmentFields,
): Promise<void> {
  const db = getDb();
  await db
    .update(assessmentReports)
    .set({
      status: "completed",
      tradeoffs: fields.tradeoffs,
      scores: fields.scores,
      recommendation: fields.recommendation,
      confidence: String(fields.confidence),
      completedAt: new Date(),
      updatedAt: new Date(),
      // Decision stays assessing — ready-to-decide is derived (completed assessment).
    })
    .where(
      and(
        eq(assessmentReports.id, assessmentId),
        inArray(assessmentReports.status, ["pending", "running"]),
      ),
    );
}

export async function failAssessmentReport(assessmentId: string, errorMessage: string) {
  const db = getDb();
  await db
    .update(assessmentReports)
    .set({
      status: "failed",
      recommendation: `Assessment failed: ${errorMessage}`,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(assessmentReports.id, assessmentId),
        inArray(assessmentReports.status, ["pending", "running"]),
      ),
    );
}

export async function runAssessmentJob(payload: Record<string, unknown>) {
  const assessmentId = String(payload.assessmentId ?? "");
  if (!assessmentId) {
    throw new Error("assessment_run requires assessmentId");
  }

  const db = getDb();
  const [report] = await db
    .select()
    .from(assessmentReports)
    .where(eq(assessmentReports.id, assessmentId))
    .limit(1);
  if (!report) throw new Error(`Assessment report not found: ${assessmentId}`);

  if (report.status === "completed" || report.status === "failed") {
    return { skipped: true as const, reason: report.status };
  }

  const deliberationId = report.deliberationReportId;
  if (!deliberationId) {
    throw new Error("Assessment missing deliberation_report_id");
  }

  const [deliberation] = await db
    .select()
    .from(deliberationReports)
    .where(eq(deliberationReports.id, deliberationId))
    .limit(1);
  if (!deliberation) {
    throw new Error(`Deliberation report not found: ${deliberationId}`);
  }

  const [decision] = await db
    .select()
    .from(decisions)
    .where(eq(decisions.id, report.decisionId))
    .limit(1);
  if (!decision) throw new Error(`Decision not found: ${report.decisionId}`);

  const snapshot = (deliberation.inputSnapshot ?? {}) as {
    specification?: Parameters<typeof rowToDraft>[0];
  };
  const specification = rowToDraft({
    problemFraming: snapshot.specification?.problemFraming ?? "",
    optionsUnderTest: snapshot.specification?.optionsUnderTest ?? [],
    constraints: snapshot.specification?.constraints ?? [],
    successCriteria: snapshot.specification?.successCriteria ?? [],
    criterionWeights: snapshot.specification?.criterionWeights ?? {},
    seatCharges: snapshot.specification?.seatCharges ?? [],
  });

  const perspectiveRows = await db
    .select()
    .from(perspectives)
    .where(eq(perspectives.reportId, deliberationId));

  const perspectiveFields: Array<{ seatKey: string; fields: PerspectiveFields }> =
    perspectiveRows.map((p) => ({
      seatKey: p.seatKey,
      fields: {
        stance: p.stance ?? "",
        risks: asStringArray(p.risks),
        recommendation: p.recommendation ?? "",
        confidence: asConfidence(p.confidence) ?? 0.5,
        dissent: p.dissent ?? "",
      },
    }));

  const { getLlmPort } = await import("@/infrastructure/llm");
  const llm = getLlmPort();
  const prompt = buildAssessmentPrompt({
    decision: {
      id: decision.id,
      question: decision.question,
      context: decision.context,
    },
    specification,
    deliberation: {
      id: deliberation.id,
      status: deliberation.status,
      synthesis: asSynthesis(deliberation.synthesis),
      perspectives: perspectiveFields,
    },
  });

  try {
    const result = await llm.complete({
      messages: [
        {
          role: "system",
          content:
            "You are the Assessment Engine for a personal decision tool. Score each option against each weighted success criterion on its merits, surface the tradeoffs that separate the options, and give a non-binding recommendation. Never create a DecisionRecord. The operator decides. Respond only with JSON matching the provided schema.",
        },
        { role: "user", content: prompt },
      ],
      schemaName: "assessment",
      responseSchema: assessmentJsonSchema,
      temperature: 0.2,
    });

    const fields = parseAssessmentOutput(result.content, specification, {
      provider: result.provider,
      model: result.model,
    });
    await completeAssessmentReport(assessmentId, fields);
    return { ok: true as const, fields };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Assessment failed";
    await failAssessmentReport(assessmentId, message);
    throw error;
  }
}

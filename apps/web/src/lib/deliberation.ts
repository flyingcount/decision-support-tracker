import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  assumptions,
  decisions,
  deliberationReports,
  perspectives,
} from "@/db/schema";
import { assertReadyForDeliberation, type SeatCharge } from "@/domain/architect";
import {
  buildSeatPrompt,
  buildSeatSystemPrompt,
  perspectiveJsonSchema,
  buildSynthesis,
  parsePerspectiveOutput,
  seatsFromSnapshot,
  type DeliberationInputSnapshot,
  type DeliberationSynthesis,
  type PerspectiveFields,
} from "@/domain/deliberation";
import { enqueueJob } from "@/infrastructure/jobs/outbox";
import { rowToDraft, getSpecificationForOperator } from "@/lib/architect";
import { getDecisionForOperator } from "@/lib/decisions";

export type PerspectiveView = {
  id: string;
  seatKey: string;
  stance: string | null;
  risks: string[];
  recommendation: string | null;
  confidence: number | null;
  dissent: string | null;
  rawOutput: unknown;
  createdAt: Date;
  updatedAt: Date;
};

export type DeliberationReportView = {
  id: string;
  decisionId: string;
  status: string;
  inputSnapshot: DeliberationInputSnapshot;
  synthesis: DeliberationSynthesis | null;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  perspectives: PerspectiveView[];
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

function asSnapshot(value: unknown): DeliberationInputSnapshot {
  const row = (value ?? {}) as Partial<DeliberationInputSnapshot>;
  return {
    decision: {
      id: String(row.decision?.id ?? ""),
      question: String(row.decision?.question ?? ""),
      context: String(row.decision?.context ?? ""),
    },
    specification: rowToDraft({
      problemFraming: row.specification?.problemFraming ?? "",
      optionsUnderTest: row.specification?.optionsUnderTest ?? [],
      constraints: row.specification?.constraints ?? [],
      successCriteria: row.specification?.successCriteria ?? [],
      criterionWeights: row.specification?.criterionWeights ?? {},
      seatCharges: row.specification?.seatCharges ?? [],
    }),
    assumptions: Array.isArray(row.assumptions)
      ? row.assumptions.map((a) => ({
          id: String(a.id ?? ""),
          statement: String(a.statement ?? ""),
          confidence: String(a.confidence ?? "medium"),
          status: String(a.status ?? "open"),
        }))
      : [],
    snappedAt: String(row.snappedAt ?? new Date().toISOString()),
  };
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

function mapPerspective(row: typeof perspectives.$inferSelect): PerspectiveView {
  return {
    id: row.id,
    seatKey: row.seatKey,
    stance: row.stance,
    risks: asStringArray(row.risks),
    recommendation: row.recommendation,
    confidence: asConfidence(row.confidence),
    dissent: row.dissent,
    rawOutput: row.rawOutput,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function loadReportView(reportId: string): Promise<DeliberationReportView | null> {
  const db = getDb();
  const [report] = await db
    .select()
    .from(deliberationReports)
    .where(eq(deliberationReports.id, reportId))
    .limit(1);
  if (!report) return null;

  const rows = await db
    .select()
    .from(perspectives)
    .where(eq(perspectives.reportId, reportId))
    .orderBy(asc(perspectives.seatKey));

  return {
    id: report.id,
    decisionId: report.decisionId,
    status: report.status,
    inputSnapshot: asSnapshot(report.inputSnapshot),
    synthesis: asSynthesis(report.synthesis),
    errorMessage: report.errorMessage,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    completedAt: report.completedAt,
    perspectives: rows.map(mapPerspective),
  };
}

export async function getDeliberationReportForOperator(
  reportId: string,
  operatorId: string,
): Promise<DeliberationReportView | null> {
  const db = getDb();
  const [report] = await db
    .select({
      id: deliberationReports.id,
      decisionId: deliberationReports.decisionId,
    })
    .from(deliberationReports)
    .where(eq(deliberationReports.id, reportId))
    .limit(1);
  if (!report) return null;

  const decision = await getDecisionForOperator(report.decisionId, operatorId);
  if (!decision) return null;

  return loadReportView(reportId);
}

export async function getLatestDeliberationForDecision(
  decisionId: string,
  operatorId: string,
): Promise<DeliberationReportView | null> {
  const decision = await getDecisionForOperator(decisionId, operatorId);
  if (!decision) return null;

  const db = getDb();
  const [latest] = await db
    .select({ id: deliberationReports.id })
    .from(deliberationReports)
    .where(eq(deliberationReports.decisionId, decisionId))
    .orderBy(desc(deliberationReports.createdAt))
    .limit(1);

  if (!latest) return null;
  return loadReportView(latest.id);
}

export async function startDeliberation(input: {
  decisionId: string;
  operatorId: string;
  /** Process seat jobs in-process immediately (default true for MVP). */
  processNow?: boolean;
}): Promise<{ report: DeliberationReportView; accepted: true; decisionStatus: string }> {
  const bundle = await getSpecificationForOperator(input.decisionId, input.operatorId);
  if (!bundle?.specification) {
    throw new Error("Council Specification is required before deliberation");
  }

  assertReadyForDeliberation(bundle.draft);

  const allowed = new Set(["draft", "specifying", "deliberating", "assessing"]);
  if (!allowed.has(bundle.decision.status)) {
    throw new Error(`Cannot start deliberation from status ${bundle.decision.status}`);
  }

  const db = getDb();

  const [running] = await db
    .select({ id: deliberationReports.id })
    .from(deliberationReports)
    .where(
      and(
        eq(deliberationReports.decisionId, input.decisionId),
        eq(deliberationReports.status, "running"),
      ),
    )
    .limit(1);
  if (running) {
    throw new Error("A deliberation is already running for this Decision");
  }

  const assumptionRows = await db
    .select()
    .from(assumptions)
    .where(eq(assumptions.decisionId, input.decisionId))
    .orderBy(asc(assumptions.createdAt));

  const snapshot: DeliberationInputSnapshot = {
    decision: {
      id: bundle.decision.id,
      question: bundle.decision.question,
      context: bundle.decision.context,
    },
    specification: structuredClone(bundle.draft),
    assumptions: assumptionRows.map((a) => ({
      id: a.id,
      statement: a.statement,
      confidence: a.confidence,
      status: a.status,
    })),
    snappedAt: new Date().toISOString(),
  };

  const seats = seatsFromSnapshot(snapshot);
  if (seats.length === 0) {
    throw new Error("Cannot start deliberation; missing: seat charges");
  }

  const [report] = await db
    .insert(deliberationReports)
    .values({
      decisionId: input.decisionId,
      status: "running",
      inputSnapshot: snapshot,
      synthesis: null,
      errorMessage: null,
    })
    .returning();

  await db
    .update(decisions)
    .set({ status: "deliberating", updatedAt: new Date() })
    .where(
      and(eq(decisions.id, input.decisionId), eq(decisions.operatorId, input.operatorId)),
    );

  for (const seat of seats) {
    await enqueueJob("deliberation_seat", {
      reportId: report.id,
      seatKey: seat.seatKey,
      decisionId: input.decisionId,
    });
  }

  if (input.processNow !== false) {
    const { processOutbox } = await import("@/infrastructure/jobs/outbox");
    // Process enough jobs for all seats (+ buffer).
    await processOutbox(Math.max(seats.length + 2, 10));
  }

  const view = await loadReportView(report.id);
  if (!view) throw new Error("Deliberation report missing after create");

  return {
    report: view,
    accepted: true,
    decisionStatus: "deliberating",
  };
}

export async function upsertPerspectiveIdempotent(input: {
  reportId: string;
  seatKey: string;
  fields: PerspectiveFields;
  rawOutput: unknown;
}): Promise<{ created: boolean; perspectiveId: string }> {
  const db = getDb();
  const [existing] = await db
    .select({ id: perspectives.id })
    .from(perspectives)
    .where(
      and(eq(perspectives.reportId, input.reportId), eq(perspectives.seatKey, input.seatKey)),
    )
    .limit(1);

  if (existing) {
    // Idempotent: keep first successful write for this seat.
    return { created: false, perspectiveId: existing.id };
  }

  const [row] = await db
    .insert(perspectives)
    .values({
      reportId: input.reportId,
      seatKey: input.seatKey,
      stance: input.fields.stance,
      risks: input.fields.risks,
      recommendation: input.fields.recommendation,
      confidence: String(input.fields.confidence),
      dissent: input.fields.dissent || null,
      rawOutput: input.rawOutput,
    })
    .onConflictDoNothing({
      target: [perspectives.reportId, perspectives.seatKey],
    })
    .returning();

  if (row) {
    return { created: true, perspectiveId: row.id };
  }

  const [afterConflict] = await db
    .select({ id: perspectives.id })
    .from(perspectives)
    .where(
      and(eq(perspectives.reportId, input.reportId), eq(perspectives.seatKey, input.seatKey)),
    )
    .limit(1);

  if (!afterConflict) {
    throw new Error("Perspective upsert failed");
  }
  return { created: false, perspectiveId: afterConflict.id };
}

export async function finalizeDeliberationReport(reportId: string): Promise<void> {
  const db = getDb();
  const [report] = await db
    .select()
    .from(deliberationReports)
    .where(eq(deliberationReports.id, reportId))
    .limit(1);
  if (!report) return;
  if (report.status === "completed" || report.status === "failed") return;

  const snapshot = asSnapshot(report.inputSnapshot);
  const expectedSeats = seatsFromSnapshot(snapshot);
  const rows = await db
    .select()
    .from(perspectives)
    .where(eq(perspectives.reportId, reportId));

  if (rows.length < expectedSeats.length) return;

  const synthesis = buildSynthesis(
    rows.map((r) => ({
      seatKey: r.seatKey,
      fields: {
        stance: r.stance ?? "",
        risks: asStringArray(r.risks),
        recommendation: r.recommendation ?? "",
        confidence: asConfidence(r.confidence) ?? 0.5,
        dissent: r.dissent ?? "",
      },
    })),
  );

  await db
    .update(deliberationReports)
    .set({
      status: "completed",
      synthesis,
      errorMessage: null,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(eq(deliberationReports.id, reportId), eq(deliberationReports.status, "running")),
    );
}

export async function failDeliberationReport(reportId: string, errorMessage: string) {
  const db = getDb();
  await db
    .update(deliberationReports)
    .set({
      status: "failed",
      errorMessage,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(deliberationReports.id, reportId),
        inArray(deliberationReports.status, ["pending", "running"]),
      ),
    );
}

export async function runDeliberationSeatJob(payload: Record<string, unknown>) {
  const reportId = String(payload.reportId ?? "");
  const seatKey = String(payload.seatKey ?? "");
  if (!reportId || !seatKey) {
    throw new Error("deliberation_seat requires reportId and seatKey");
  }

  const db = getDb();
  const [report] = await db
    .select()
    .from(deliberationReports)
    .where(eq(deliberationReports.id, reportId))
    .limit(1);
  if (!report) throw new Error(`Deliberation report not found: ${reportId}`);

  if (report.status === "failed" || report.status === "completed") {
    return { skipped: true as const, reason: report.status };
  }

  const [existing] = await db
    .select({ id: perspectives.id })
    .from(perspectives)
    .where(and(eq(perspectives.reportId, reportId), eq(perspectives.seatKey, seatKey)))
    .limit(1);
  if (existing) {
    await finalizeDeliberationReport(reportId);
    return { skipped: true as const, reason: "already_written", perspectiveId: existing.id };
  }

  const snapshot = asSnapshot(report.inputSnapshot);
  const seat: SeatCharge | undefined = seatsFromSnapshot(snapshot).find(
    (s) => s.seatKey === seatKey,
  );
  if (!seat) {
    throw new Error(`Seat ${seatKey} not found in frozen input snapshot`);
  }

  const { getLlmPort } = await import("@/infrastructure/llm");
  const llm = getLlmPort();
  const prompt = buildSeatPrompt({ seat, snapshot });

  try {
    const result = await llm.complete({
      messages: [
        { role: "system", content: buildSeatSystemPrompt(seat) },
        { role: "user", content: prompt },
      ],
      schemaName: "perspective",
      responseSchema: perspectiveJsonSchema,
      temperature: 0.7,
    });

    const fields = parsePerspectiveOutput(result.content);
    await upsertPerspectiveIdempotent({
      reportId,
      seatKey,
      fields,
      rawOutput: {
        provider: result.provider,
        model: result.model,
        content: result.content,
      },
    });
    await finalizeDeliberationReport(reportId);
    return { ok: true as const, seatKey, fields };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Seat deliberation failed";
    await failDeliberationReport(reportId, `Seat ${seatKey} failed: ${message}`);
    throw error;
  }
}

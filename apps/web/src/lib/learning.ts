import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  assumptions,
  decisionRecords,
  decisions,
  lessons,
  outcomeReviews,
} from "@/db/schema";
import type { AssumptionConfidence, AssumptionStatus } from "@/domain/architect";
import {
  canCompleteOutcomeReview,
  canUpdateAssumptionLearning,
  parseLessonBody,
  parseOutcomeReviewInput,
  summarizeCalibration,
  type AssumptionLearningPatch,
  type CalibrationSummary,
  type ResultVsExpectation,
} from "@/domain/learning";
import {
  buildDueReviewList,
  todayIso,
  type ClassifiedDueReview,
} from "@/domain/review-schedule";
import { getDecisionForOperator } from "@/lib/decisions";
import { getDecisionRecordForOperator } from "@/lib/record";

export type OutcomeReviewView = {
  id: string;
  decisionId: string;
  verdict: string;
  notes: string;
  resultVsExpectation: ResultVsExpectation | null;
  createdAt: Date;
  updatedAt: Date;
};

export type LessonView = {
  id: string;
  decisionId: string;
  outcomeReviewId: string | null;
  body: string;
  createdAt: Date;
};

function mapReview(row: typeof outcomeReviews.$inferSelect): OutcomeReviewView {
  return {
    id: row.id,
    decisionId: row.decisionId,
    verdict: row.verdict,
    notes: row.notes,
    resultVsExpectation: (row.resultVsExpectation as ResultVsExpectation | null) ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapLesson(row: typeof lessons.$inferSelect): LessonView {
  return {
    id: row.id,
    decisionId: row.decisionId,
    outcomeReviewId: row.outcomeReviewId,
    body: row.body,
    createdAt: row.createdAt,
  };
}

export async function getOutcomeReviewForOperator(
  decisionId: string,
  operatorId: string,
): Promise<OutcomeReviewView | null> {
  const decision = await getDecisionForOperator(decisionId, operatorId);
  if (!decision) return null;

  const db = getDb();
  const [row] = await db
    .select()
    .from(outcomeReviews)
    .where(eq(outcomeReviews.decisionId, decisionId))
    .limit(1);

  return row ? mapReview(row) : null;
}

export async function listLessonsForOperator(
  decisionId: string,
  operatorId: string,
): Promise<LessonView[] | null> {
  const decision = await getDecisionForOperator(decisionId, operatorId);
  if (!decision) return null;

  const db = getDb();
  const rows = await db
    .select()
    .from(lessons)
    .where(eq(lessons.decisionId, decisionId))
    .orderBy(asc(lessons.createdAt));

  return rows.map(mapLesson);
}

export async function completeOutcomeReview(input: {
  decisionId: string;
  operatorId: string;
  body: {
    verdict?: unknown;
    notes?: unknown;
    resultVsExpectation?: unknown;
    lesson?: unknown;
    assumptionUpdates?: AssumptionLearningPatch[];
  };
}): Promise<{
  review: OutcomeReviewView;
  lesson: LessonView | null;
  decisionStatus: "reviewed";
}> {
  const decision = await getDecisionForOperator(input.decisionId, input.operatorId);
  if (!decision) throw new Error("Decision not found");

  if (!canCompleteOutcomeReview(decision.status)) {
    throw new Error(`Cannot complete OutcomeReview from status ${decision.status}`);
  }

  const record = await getDecisionRecordForOperator(input.decisionId, input.operatorId);
  if (!record) {
    throw new Error("DecisionRecord is required before OutcomeReview");
  }

  const parsed = parseOutcomeReviewInput(input.body);
  const lessonBody =
    input.body.lesson !== undefined &&
    input.body.lesson !== null &&
    String(input.body.lesson).trim() !== ""
      ? parseLessonBody(input.body.lesson)
      : null;

  const db = getDb();

  const [existing] = await db
    .select({ id: outcomeReviews.id })
    .from(outcomeReviews)
    .where(eq(outcomeReviews.decisionId, input.decisionId))
    .limit(1);
  if (existing) {
    throw new Error("OutcomeReview already exists for this Decision");
  }

  const updates = Array.isArray(input.body.assumptionUpdates)
    ? input.body.assumptionUpdates
    : [];

  for (const patch of updates) {
    await applyAssumptionLearningPatch({
      decisionId: input.decisionId,
      operatorId: input.operatorId,
      patch,
      decisionStatus: decision.status,
    });
  }

  const [review] = await db
    .insert(outcomeReviews)
    .values({
      decisionId: input.decisionId,
      verdict: parsed.verdict,
      notes: parsed.notes,
      resultVsExpectation: parsed.resultVsExpectation,
    })
    .returning();

  let lesson: LessonView | null = null;
  if (lessonBody) {
    const [lessonRow] = await db
      .insert(lessons)
      .values({
        decisionId: input.decisionId,
        outcomeReviewId: review.id,
        body: lessonBody,
      })
      .returning();
    lesson = mapLesson(lessonRow);
  }

  await db
    .update(decisions)
    .set({ status: "reviewed", updatedAt: new Date() })
    .where(
      and(eq(decisions.id, input.decisionId), eq(decisions.operatorId, input.operatorId)),
    );

  return {
    review: mapReview(review),
    lesson,
    decisionStatus: "reviewed",
  };
}

export async function createLesson(input: {
  decisionId: string;
  operatorId: string;
  body: unknown;
  outcomeReviewId?: string;
}): Promise<LessonView> {
  const decision = await getDecisionForOperator(input.decisionId, input.operatorId);
  if (!decision) throw new Error("Decision not found");

  if (decision.status !== "decided" && decision.status !== "reviewed") {
    throw new Error("Lessons can only be captured after DecisionRecord exists");
  }

  const text = parseLessonBody(input.body);
  const db = getDb();

  let outcomeReviewId = input.outcomeReviewId ?? null;
  if (!outcomeReviewId) {
    const [review] = await db
      .select({ id: outcomeReviews.id })
      .from(outcomeReviews)
      .where(eq(outcomeReviews.decisionId, input.decisionId))
      .limit(1);
    outcomeReviewId = review?.id ?? null;
  }

  const [row] = await db
    .insert(lessons)
    .values({
      decisionId: input.decisionId,
      outcomeReviewId,
      body: text,
    })
    .returning();

  return mapLesson(row);
}

async function applyAssumptionLearningPatch(input: {
  decisionId: string;
  operatorId: string;
  patch: AssumptionLearningPatch;
  decisionStatus: string;
}) {
  if (!canUpdateAssumptionLearning(input.decisionStatus)) {
    throw new Error("Assumption learning fields are locked after review");
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(assumptions)
    .where(
      and(
        eq(assumptions.id, input.patch.assumptionId),
        eq(assumptions.decisionId, input.decisionId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error(`Assumption not found: ${input.patch.assumptionId}`);
  }

  const patch: {
    confidence?: AssumptionConfidence;
    status?: AssumptionStatus;
    updatedAt: Date;
  } = { updatedAt: new Date() };

  if (input.patch.confidence) patch.confidence = input.patch.confidence;
  if (input.patch.status) patch.status = input.patch.status;

  if (!patch.confidence && !patch.status) {
    throw new Error("Assumption update requires confidence and/or status");
  }

  await db
    .update(assumptions)
    .set(patch)
    .where(eq(assumptions.id, input.patch.assumptionId));
}

/** Decided-but-not-reviewed decisions with a review date: overdue first, then due soon. */
export async function listDueReviewsForOperator(
  operatorId: string,
  options: { today?: string; soonDays?: number; includeUpcoming?: boolean } = {},
): Promise<ClassifiedDueReview[]> {
  const db = getDb();
  const rows = await db
    .select({
      decisionId: decisions.id,
      question: decisions.question,
      reviewDueAt: decisionRecords.reviewDueAt,
    })
    .from(decisionRecords)
    .innerJoin(decisions, eq(decisions.id, decisionRecords.decisionId))
    .where(
      and(
        eq(decisions.operatorId, operatorId),
        eq(decisions.status, "decided"),
        isNotNull(decisionRecords.reviewDueAt),
      ),
    );

  return buildDueReviewList(
    rows.map((r) => ({ decisionId: r.decisionId, question: r.question, reviewDueAt: r.reviewDueAt! })),
    options.today ?? todayIso(),
    { soonDays: options.soonDays, includeUpcoming: options.includeUpcoming },
  );
}

export type PastLessonView = {
  id: string;
  decisionId: string;
  question: string;
  body: string;
  createdAt: Date;
};

/** Most recent lessons across the operator's decisions (optionally excluding one decision). */
export async function listRecentLessonsForOperator(
  operatorId: string,
  options: { limit?: number; excludeDecisionId?: string } = {},
): Promise<PastLessonView[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: lessons.id,
      decisionId: lessons.decisionId,
      question: decisions.question,
      body: lessons.body,
      createdAt: lessons.createdAt,
    })
    .from(lessons)
    .innerJoin(decisions, eq(decisions.id, lessons.decisionId))
    .where(eq(decisions.operatorId, operatorId))
    .orderBy(desc(lessons.createdAt))
    .limit((options.limit ?? 5) + 1);

  return rows
    .filter((r) => r.decisionId !== options.excludeDecisionId)
    .slice(0, options.limit ?? 5);
}

/** Stated confidence vs how reviewed outcomes actually landed. */
export async function getCalibrationSummaryForOperator(
  operatorId: string,
): Promise<CalibrationSummary> {
  const db = getDb();
  const rows = await db
    .select({
      confidencePct: decisionRecords.confidencePct,
      resultVsExpectation: outcomeReviews.resultVsExpectation,
    })
    .from(outcomeReviews)
    .innerJoin(decisions, eq(decisions.id, outcomeReviews.decisionId))
    .leftJoin(decisionRecords, eq(decisionRecords.decisionId, outcomeReviews.decisionId))
    .where(eq(decisions.operatorId, operatorId));
  return summarizeCalibration(rows);
}

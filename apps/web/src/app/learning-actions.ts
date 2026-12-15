"use server";

import type { AssumptionConfidence, AssumptionStatus } from "@/domain/architect";
import { requireSession } from "@/lib/auth";
import { completeOutcomeReview, createLesson } from "@/lib/learning";

export type LearningActionState = {
  error?: string;
  ok?: boolean;
  reviewId?: string;
  lessonId?: string;
  decisionStatus?: string;
};

export async function completeOutcomeReviewAction(
  decisionId: string,
  input: {
    verdict: string;
    notes: string;
    resultVsExpectation: string;
    lesson?: string;
    assumptionUpdates?: Array<{
      assumptionId: string;
      confidence?: AssumptionConfidence;
      status?: AssumptionStatus;
    }>;
  },
): Promise<LearningActionState> {
  try {
    const operator = await requireSession();
    const result = await completeOutcomeReview({
      decisionId,
      operatorId: operator.id,
      body: input,
    });
    return {
      ok: true,
      reviewId: result.review.id,
      lessonId: result.lesson?.id,
      decisionStatus: result.decisionStatus,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not complete OutcomeReview",
    };
  }
}

export async function createLessonAction(
  decisionId: string,
  body: string,
): Promise<LearningActionState> {
  try {
    const operator = await requireSession();
    const lesson = await createLesson({
      decisionId,
      operatorId: operator.id,
      body,
    });
    return { ok: true, lessonId: lesson.id };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not create lesson",
    };
  }
}

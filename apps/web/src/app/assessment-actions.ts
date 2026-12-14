"use server";

import { requireSession } from "@/lib/auth";
import { startAssessment } from "@/lib/assessment";
import { processOutbox } from "@/infrastructure/jobs/outbox";

export type AssessmentActionState = {
  error?: string;
  ok?: boolean;
  reportId?: string;
  status?: string;
};

export async function startAssessmentAction(
  decisionId: string,
): Promise<AssessmentActionState> {
  try {
    const operator = await requireSession();
    const result = await startAssessment({
      decisionId,
      operatorId: operator.id,
      processNow: true,
    });
    return {
      ok: true,
      reportId: result.report.id,
      status: result.report.status,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not start assessment",
    };
  }
}

export async function refreshAssessmentAction(
  _reportId: string,
): Promise<AssessmentActionState> {
  try {
    await requireSession();
    await processOutbox(5);
    return { ok: true };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not refresh assessment",
    };
  }
}

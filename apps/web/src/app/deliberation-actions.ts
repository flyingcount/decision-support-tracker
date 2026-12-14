"use server";

import { requireSession } from "@/lib/auth";
import { startDeliberation } from "@/lib/deliberation";
import { processOutbox } from "@/infrastructure/jobs/outbox";

export type DeliberationActionState = {
  error?: string;
  ok?: boolean;
  reportId?: string;
  status?: string;
};

export async function startDeliberationAction(
  decisionId: string,
): Promise<DeliberationActionState> {
  try {
    const operator = await requireSession();
    const result = await startDeliberation({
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
      error: error instanceof Error ? error.message : "Could not start deliberation",
    };
  }
}

export async function refreshDeliberationAction(
  _reportId: string,
): Promise<DeliberationActionState> {
  try {
    await requireSession();
    await processOutbox(10);
    return { ok: true };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not refresh deliberation",
    };
  }
}

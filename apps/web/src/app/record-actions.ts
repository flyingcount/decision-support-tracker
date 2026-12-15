"use server";

import { requireSession } from "@/lib/auth";
import { createDecisionRecord } from "@/lib/record";

export type RecordActionState = {
  error?: string;
  ok?: boolean;
  recordId?: string;
  decisionStatus?: string;
};

export async function createDecisionRecordAction(
  decisionId: string,
  input: {
    chosenOptions: Array<{ id: string; label: string; notes?: string }>;
    rationale: string;
    dissent?: string;
    expectedOutcome: string;
    confidencePct: number;
    preMortem?: string;
    reviewDueAt: string;
  },
): Promise<RecordActionState> {
  try {
    const operator = await requireSession();
    const result = await createDecisionRecord({
      decisionId,
      operatorId: operator.id,
      body: input,
    });
    return {
      ok: true,
      recordId: result.record.id,
      decisionStatus: result.decisionStatus,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not create DecisionRecord",
    };
  }
}

"use server";

import {
  type AssumptionConfidence,
  type AssumptionStatus,
  type CouncilSpecDraft,
} from "@/domain/architect";
import {
  completeArchitectInterview,
  createAssumption,
  updateAssumption,
  updateSpecification,
} from "@/lib/architect";
import { requireSession } from "@/lib/auth";

export type ArchitectActionState = {
  error?: string;
  ok?: boolean;
  status?: string;
};

export async function completeInterviewAction(
  decisionId: string,
  draft: CouncilSpecDraft,
): Promise<ArchitectActionState> {
  try {
    const operator = await requireSession();
    const result = await completeArchitectInterview({
      decisionId,
      operatorId: operator.id,
      draft,
    });
    return { ok: true, status: result.status };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Interview save failed" };
  }
}

export async function updateSpecificationAction(
  decisionId: string,
  draft: CouncilSpecDraft,
): Promise<ArchitectActionState> {
  try {
    const operator = await requireSession();
    await updateSpecification({
      decisionId,
      operatorId: operator.id,
      draft,
    });
    return { ok: true };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Specification save failed" };
  }
}

export async function createAssumptionAction(
  decisionId: string,
  input: {
    statement: string;
    confidence?: AssumptionConfidence;
    status?: AssumptionStatus;
  },
): Promise<ArchitectActionState> {
  try {
    const operator = await requireSession();
    await createAssumption({
      decisionId,
      operatorId: operator.id,
      statement: input.statement,
      confidence: input.confidence,
      status: input.status,
    });
    return { ok: true };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not add assumption" };
  }
}

export async function updateAssumptionAction(
  assumptionId: string,
  patch: {
    statement?: string;
    confidence?: AssumptionConfidence;
    status?: AssumptionStatus;
  },
): Promise<ArchitectActionState> {
  try {
    const operator = await requireSession();
    await updateAssumption({
      assumptionId,
      operatorId: operator.id,
      ...patch,
    });
    return { ok: true };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not update assumption" };
  }
}

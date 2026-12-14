/** DecisionRecord domain types and pure helpers (no DB / framework imports). */

export type ChosenOption = {
  id: string;
  label: string;
  notes?: string;
};

export type DecisionRecordInput = {
  chosenOptions: ChosenOption[];
  rationale: string;
  dissent?: string;
};

export function normalizeChosenOptions(value: unknown): ChosenOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (typeof item === "string") {
        const label = item.trim();
        if (!label) return null;
        return { id: `opt_${index + 1}`, label };
      }
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const label = String(row.label ?? row.optionLabel ?? "").trim();
      if (!label) return null;
      const notes = String(row.notes ?? "").trim();
      return {
        id: String(row.id ?? row.optionId ?? `opt_${index + 1}`),
        label,
        ...(notes ? { notes } : {}),
      };
    })
    .filter((o): o is ChosenOption => Boolean(o));
}

export function parseDecisionRecordInput(body: {
  chosenOptions?: unknown;
  rationale?: unknown;
  dissent?: unknown;
}): DecisionRecordInput {
  const chosenOptions = normalizeChosenOptions(body.chosenOptions);
  const rationale = String(body.rationale ?? "").trim();
  const dissent = String(body.dissent ?? "").trim();

  if (chosenOptions.length === 0) {
    throw new Error("At least one chosen option is required");
  }
  if (!rationale) {
    throw new Error("Rationale is required");
  }

  return {
    chosenOptions,
    rationale,
    ...(dissent ? { dissent } : {}),
  };
}

/** Spine honesty: Record requires a completed AssessmentReport while Decision is assessing. */
export function canCreateDecisionRecord(input: {
  decisionStatus: string;
  assessmentStatus: string | null | undefined;
}): boolean {
  return (
    input.decisionStatus === "assessing" && input.assessmentStatus === "completed"
  );
}

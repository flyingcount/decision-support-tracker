"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AssumptionConfidence, AssumptionStatus } from "@/domain/architect";
import { createAssumptionAction, updateAssumptionAction } from "@/app/architect-actions";

export type AssumptionRow = {
  id: string;
  statement: string;
  confidence: string;
  status: string;
};

type Props = {
  decisionId: string;
  initialAssumptions: AssumptionRow[];
  /** Create + statement edit (until decided). */
  editable: boolean;
  /** Confidence/status during Outcome Review while decided (M5). */
  learningEditable?: boolean;
};

const CONFIDENCE: AssumptionConfidence[] = ["low", "medium", "high"];
const STATUSES: AssumptionStatus[] = ["open", "validated", "invalidated", "retired"];

export function AssumptionsPanel({
  decisionId,
  initialAssumptions,
  editable,
  learningEditable = editable,
}: Props) {
  const router = useRouter();
  const [statement, setStatement] = useState("");
  const [confidence, setConfidence] = useState<AssumptionConfidence>("medium");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function refresh() {
    router.refresh();
  }

  function addAssumption() {
    setError(null);
    startTransition(async () => {
      const result = await createAssumptionAction(decisionId, {
        statement,
        confidence,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setStatement("");
      setConfidence("medium");
      refresh();
    });
  }

  function patchAssumption(
    id: string,
    patch: { statement?: string; confidence?: AssumptionConfidence; status?: AssumptionStatus },
  ) {
    setError(null);
    startTransition(async () => {
      const result = await updateAssumptionAction(id, patch);
      if (result.error) {
        setError(result.error);
        return;
      }
      refresh();
    });
  }

  return (
    <section className="card" style={{ display: "grid", gap: "1rem" }}>
      <header>
        <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Assumptions</h2>
        <p className="muted" style={{ margin: "0.35rem 0 0" }}>
          Track what you are treating as true. Statements editable until decided; confidence/status
          can update during Outcome Review.
        </p>
      </header>

      {initialAssumptions.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          No assumptions yet.
        </p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "0.75rem" }}>
          {initialAssumptions.map((row) => (
            <li
              key={row.id}
              style={{
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: "0.85rem",
                background: "var(--bg)",
                display: "grid",
                gap: "0.65rem",
              }}
            >
              {editable ? (
                <textarea
                  rows={2}
                  defaultValue={row.statement}
                  onBlur={(e) => {
                    const next = e.target.value.trim();
                    if (next && next !== row.statement) {
                      patchAssumption(row.id, { statement: next });
                    }
                  }}
                  style={{
                    width: "100%",
                    borderRadius: 10,
                    border: "1px solid var(--border)",
                    background: "var(--bg-elevated)",
                    color: "var(--text)",
                    padding: "0.55rem 0.7rem",
                  }}
                />
              ) : (
                <div style={{ whiteSpace: "pre-wrap" }}>{row.statement}</div>
              )}
              <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
                <label className="field" style={{ minWidth: 140, flex: 1 }}>
                  <span>Confidence</span>
                  <select
                    className="select"
                    value={row.confidence}
                    disabled={(!editable && !learningEditable) || pending}
                    onChange={(e) =>
                      patchAssumption(row.id, {
                        confidence: e.target.value as AssumptionConfidence,
                      })
                    }
                  >
                    {CONFIDENCE.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field" style={{ minWidth: 160, flex: 1 }}>
                  <span>Status</span>
                  <select
                    className="select"
                    value={row.status}
                    disabled={(!editable && !learningEditable) || pending}
                    onChange={(e) =>
                      patchAssumption(row.id, {
                        status: e.target.value as AssumptionStatus,
                      })
                    }
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editable ? (
        <div style={{ display: "grid", gap: "0.75rem" }}>
          <div className="field">
            <label htmlFor="new-assumption">New assumption</label>
            <textarea
              id="new-assumption"
              rows={3}
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              placeholder="We assume customers will accept a 20-minute longer commute."
            />
          </div>
          <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", alignItems: "end" }}>
            <label className="field" style={{ minWidth: 160 }}>
              <span>Confidence</span>
              <select
                className="select"
                value={confidence}
                onChange={(e) => setConfidence(e.target.value as AssumptionConfidence)}
              >
                {CONFIDENCE.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-primary"
              onClick={addAssumption}
              disabled={pending || !statement.trim()}
            >
              {pending ? "Adding…" : "Add assumption"}
            </button>
          </div>
        </div>
      ) : learningEditable ? (
        <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
          Statements are locked. Confidence and status can still be updated during Outcome Review.
        </p>
      ) : (
        <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
          Assumptions are locked because this Decision is reviewed.
        </p>
      )}

      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}

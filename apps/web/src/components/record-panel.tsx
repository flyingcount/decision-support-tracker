"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createDecisionRecordAction } from "@/app/record-actions";
import type { SpecOption } from "@/domain/architect";
import type { DecisionRecordView } from "@/lib/record";

type Props = {
  decisionId: string;
  options: SpecOption[];
  canCreate: boolean;
  blockedReason: string | null;
  initialRecord: DecisionRecordView | null;
};

export function RecordPanel({
  decisionId,
  options,
  canCreate,
  blockedReason,
  initialRecord,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const o of options) initial[o.id] = false;
    return initial;
  });
  const [rationale, setRationale] = useState("");
  const [dissent, setDissent] = useState("");

  const chosenCount = useMemo(
    () => Object.values(selected).filter(Boolean).length,
    [selected],
  );

  function toggle(id: string) {
    setSelected((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function create() {
    setError(null);
    const chosenOptions = options.filter((o) => selected[o.id]);
    startTransition(async () => {
      const result = await createDecisionRecordAction(decisionId, {
        chosenOptions: chosenOptions.map((o) => ({
          id: o.id,
          label: o.label,
          ...(o.notes ? { notes: o.notes } : {}),
        })),
        rationale,
        ...(dissent.trim() ? { dissent: dissent.trim() } : {}),
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  if (initialRecord) {
    return (
      <div style={{ display: "grid", gap: "1.25rem" }}>
        <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
          <header
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: "1rem",
              flexWrap: "wrap",
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Decision Record</h2>
              <p className="muted" style={{ margin: "0.35rem 0 0" }}>
                Immutable binding record. Chosen options and rationale cannot be updated.
              </p>
            </div>
            <span
              className="badge"
              style={{
                color: "var(--ok)",
                borderColor: "color-mix(in srgb, var(--ok) 35%, transparent)",
                background: "color-mix(in srgb, var(--ok) 14%, transparent)",
              }}
            >
              immutable
            </span>
          </header>

          <div>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>Chosen options</h3>
            <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.35rem" }}>
              {initialRecord.chosenOptions.map((o) => (
                <li key={o.id}>
                  <strong>{o.label}</strong>
                  {o.notes ? (
                    <span className="muted" style={{ marginLeft: "0.35rem" }}>
                      — {o.notes}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>Rationale</h3>
            <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{initialRecord.rationale}</p>
          </div>

          {initialRecord.dissent ? (
            <div>
              <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>Dissent noted</h3>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{initialRecord.dissent}</p>
            </div>
          ) : null}

          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            Recorded{" "}
            {typeof initialRecord.createdAt === "string"
              ? new Date(initialRecord.createdAt).toLocaleString()
              : initialRecord.createdAt.toLocaleString()}
          </p>
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
        <header>
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Create Decision Record</h2>
          <p className="muted" style={{ margin: "0.35rem 0 0" }}>
            You decide. Choose option(s) and write the rationale. This record becomes immutable.
          </p>
        </header>

        {!canCreate && blockedReason ? (
          <p className="muted" style={{ margin: 0 }}>
            {blockedReason}
          </p>
        ) : null}

        {canCreate ? (
          <>
            <fieldset style={{ border: "none", margin: 0, padding: 0, display: "grid", gap: "0.55rem" }}>
              <legend style={{ fontWeight: 600, marginBottom: "0.25rem" }}>Chosen options</legend>
              {options.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  No options on the Council Specification.
                </p>
              ) : (
                options.map((o) => (
                  <label
                    key={o.id}
                    style={{
                      display: "flex",
                      gap: "0.65rem",
                      alignItems: "flex-start",
                      padding: "0.65rem 0.75rem",
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selected[o.id])}
                      onChange={() => toggle(o.id)}
                      style={{ marginTop: "0.2rem" }}
                    />
                    <span>
                      <strong>{o.label}</strong>
                      {o.notes ? (
                        <span className="muted" style={{ display: "block", fontSize: "0.85rem" }}>
                          {o.notes}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))
              )}
            </fieldset>

            <div className="field">
              <label htmlFor="rationale">Rationale</label>
              <textarea
                id="rationale"
                rows={5}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                placeholder="Why these option(s)? What risks are accepted?"
              />
            </div>

            <div className="field">
              <label htmlFor="dissent">Dissent (optional)</label>
              <textarea
                id="dissent"
                rows={3}
                value={dissent}
                onChange={(e) => setDissent(e.target.value)}
                placeholder="Material disagreement or minority view to preserve."
              />
            </div>

            {error ? <p className="error">{error}</p> : null}

            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending || chosenCount === 0 || !rationale.trim()}
                onClick={create}
              >
                {pending ? "Recording…" : "Create DecisionRecord"}
              </button>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}

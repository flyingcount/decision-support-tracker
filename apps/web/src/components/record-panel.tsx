"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createDecisionRecordAction } from "@/app/record-actions";
import type { SpecOption } from "@/domain/architect";
import type { KeyAssumption } from "@/domain/record";
import type { DecisionRecordView } from "@/lib/record";

type Props = {
  decisionId: string;
  options: SpecOption[];
  canCreate: boolean;
  blockedReason: string | null;
  initialRecord: DecisionRecordView | null;
  /** Current assumptions — frozen into the record when it is created. */
  currentAssumptions: KeyAssumption[];
  today: string;
  defaultReviewDate: string;
};

const REVIEW_PRESETS = [
  { label: "1 month", days: 30 },
  { label: "3 months", days: 90 },
  { label: "6 months", days: 182 },
  { label: "1 year", days: 365 },
];

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function RecordPanel({
  decisionId,
  options,
  canCreate,
  blockedReason,
  initialRecord,
  currentAssumptions,
  today,
  defaultReviewDate,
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
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [confidencePct, setConfidencePct] = useState(70);
  const [preMortem, setPreMortem] = useState("");
  const [reviewDueAt, setReviewDueAt] = useState(defaultReviewDate);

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
        expectedOutcome,
        confidencePct,
        ...(preMortem.trim() ? { preMortem: preMortem.trim() } : {}),
        reviewDueAt,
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
                Immutable binding record. Choice, rationale and prediction cannot be updated.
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

        <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Prediction</h2>
          {initialRecord.expectedOutcome ? (
            <>
              <div>
                <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>
                  Expected outcome · {initialRecord.confidencePct ?? "—"}% confident
                </h3>
                <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{initialRecord.expectedOutcome}</p>
              </div>
              {initialRecord.preMortem ? (
                <div>
                  <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>
                    Pre-mortem: if this fails, why?
                  </h3>
                  <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{initialRecord.preMortem}</p>
                </div>
              ) : null}
              {initialRecord.keyAssumptions.length ? (
                <div>
                  <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>
                    Key assumptions at decision time
                  </h3>
                  <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.35rem" }}>
                    {initialRecord.keyAssumptions.map((a, i) => (
                      <li key={`${i}-${a.statement.slice(0, 20)}`}>
                        {a.statement}{" "}
                        <span className="muted" style={{ fontSize: "0.85rem" }}>
                          ({a.confidence} · {a.status})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p style={{ margin: 0 }}>
                Review due <strong>{formatDate(initialRecord.reviewDueAt)}</strong>
                {initialRecord.reviewDueAt ? (
                  <>
                    {" · "}
                    <a href={`/api/v1/decisions/${decisionId}/review.ics`}>Add to calendar (.ics)</a>
                  </>
                ) : null}
              </p>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              This record was created before predictions were captured.
            </p>
          )}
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
            You decide. Choose option(s), write the rationale and make a prediction you can check
            later. This record becomes immutable.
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

            <h3 style={{ margin: "0.5rem 0 0", fontSize: "1rem" }}>Prediction</h3>

            <div className="field">
              <label htmlFor="expected-outcome">Expected outcome</label>
              <textarea
                id="expected-outcome"
                rows={3}
                value={expectedOutcome}
                onChange={(e) => setExpectedOutcome(e.target.value)}
                placeholder="What specifically do you expect to happen, and by when? Make it checkable."
              />
            </div>

            <div className="field">
              <label htmlFor="confidence-pct">
                How confident are you in that outcome? <strong>{confidencePct}%</strong>
              </label>
              <input
                id="confidence-pct"
                type="range"
                min={0}
                max={100}
                step={5}
                value={confidencePct}
                onChange={(e) => setConfidencePct(Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label htmlFor="pre-mortem">Pre-mortem: it&apos;s a year from now and this failed. Why?</label>
              <textarea
                id="pre-mortem"
                rows={3}
                value={preMortem}
                onChange={(e) => setPreMortem(e.target.value)}
                placeholder="The most likely reasons this goes wrong."
              />
            </div>

            <div>
              <p style={{ margin: "0 0 0.35rem", fontWeight: 600, fontSize: "0.9rem" }}>
                Key assumptions (frozen into the record)
              </p>
              {currentAssumptions.length ? (
                <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.25rem" }}>
                  {currentAssumptions.map((a, i) => (
                    <li key={`${i}-${a.statement.slice(0, 20)}`}>
                      {a.statement}{" "}
                      <span className="muted" style={{ fontSize: "0.85rem" }}>
                        ({a.confidence} · {a.status})
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
                  No assumptions recorded. Add them on the Specification page before recording if
                  they matter.
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="review-due">Review the outcome on</label>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                <input
                  id="review-due"
                  type="date"
                  min={today}
                  value={reviewDueAt}
                  onChange={(e) => setReviewDueAt(e.target.value)}
                />
                {REVIEW_PRESETS.map((p) => (
                  <button
                    key={p.days}
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setReviewDueAt(addDays(today, p.days))}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {error ? <p className="error">{error}</p> : null}

            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={
                  pending ||
                  chosenCount === 0 ||
                  !rationale.trim() ||
                  !expectedOutcome.trim() ||
                  !reviewDueAt
                }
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

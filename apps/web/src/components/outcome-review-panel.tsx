"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { completeOutcomeReviewAction } from "@/app/learning-actions";
import type { AssumptionConfidence, AssumptionStatus } from "@/domain/architect";
import type { LessonView, OutcomeReviewView } from "@/lib/learning";

export type AssumptionRow = {
  id: string;
  statement: string;
  confidence: string;
  status: string;
};

type Props = {
  decisionId: string;
  canComplete: boolean;
  blockedReason: string | null;
  initialReview: OutcomeReviewView | null;
  initialLessons: LessonView[];
  assumptions: AssumptionRow[];
};

const CONFIDENCE: AssumptionConfidence[] = ["low", "medium", "high"];
const STATUSES: AssumptionStatus[] = ["open", "validated", "invalidated", "retired"];

export function OutcomeReviewPanel({
  decisionId,
  canComplete,
  blockedReason,
  initialReview,
  initialLessons,
  assumptions,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [verdict, setVerdict] = useState("");
  const [notes, setNotes] = useState("");
  const [lesson, setLesson] = useState("");
  const [assumptionState, setAssumptionState] = useState(() =>
    Object.fromEntries(
      assumptions.map((a) => [
        a.id,
        { confidence: a.confidence as AssumptionConfidence, status: a.status as AssumptionStatus },
      ]),
    ),
  );

  function complete() {
    setError(null);
    const assumptionUpdates = assumptions
      .map((a) => {
        const next = assumptionState[a.id];
        if (!next) return null;
        const changed =
          next.confidence !== a.confidence || next.status !== a.status;
        if (!changed) return null;
        return {
          assumptionId: a.id,
          confidence: next.confidence,
          status: next.status,
        };
      })
      .filter((u): u is NonNullable<typeof u> => Boolean(u));

    startTransition(async () => {
      const result = await completeOutcomeReviewAction(decisionId, {
        verdict,
        notes,
        ...(lesson.trim() ? { lesson: lesson.trim() } : {}),
        ...(assumptionUpdates.length ? { assumptionUpdates } : {}),
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  if (initialReview) {
    return (
      <div style={{ display: "grid", gap: "1.25rem" }}>
        <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
          <header>
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Outcome Review</h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              Verdict versus expectations. No commitments or Execute checklist.
            </p>
          </header>
          <div>
            <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>Verdict</h3>
            <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{initialReview.verdict}</p>
          </div>
          {initialReview.notes ? (
            <div>
              <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>Notes</h3>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{initialReview.notes}</p>
            </div>
          ) : null}
        </section>

        <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Lessons</h2>
          {initialLessons.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No lessons captured.
            </p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.5rem" }}>
              {initialLessons.map((l) => (
                <li key={l.id} style={{ whiteSpace: "pre-wrap" }}>
                  {l.body}
                </li>
              ))}
            </ul>
          )}
        </section>

        {assumptions.length > 0 ? (
          <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Assumptions (after review)</h2>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "0.65rem" }}>
              {assumptions.map((a) => (
                <li
                  key={a.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: "0.85rem",
                  }}
                >
                  <div style={{ whiteSpace: "pre-wrap", marginBottom: "0.35rem" }}>
                    {a.statement}
                  </div>
                  <div className="muted" style={{ fontSize: "0.85rem" }}>
                    {a.confidence} · {a.status}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
        <header>
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Complete Outcome Review</h2>
          <p className="muted" style={{ margin: "0.35rem 0 0" }}>
            Capture how the decision played out, update assumption confidence/status, and store a
            lesson. Completing moves the Decision to reviewed.
          </p>
        </header>

        {!canComplete && blockedReason ? (
          <p className="muted" style={{ margin: 0 }}>
            {blockedReason}
          </p>
        ) : null}

        {canComplete ? (
          <>
            <div className="field">
              <label htmlFor="verdict">Verdict vs expectations</label>
              <textarea
                id="verdict"
                rows={4}
                value={verdict}
                onChange={(e) => setVerdict(e.target.value)}
                placeholder="Did outcomes match success criteria? What surprised you?"
              />
            </div>

            <div className="field">
              <label htmlFor="review-notes">Notes</label>
              <textarea
                id="review-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional context for the review."
              />
            </div>

            {assumptions.length > 0 ? (
              <div style={{ display: "grid", gap: "0.75rem" }}>
                <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Update assumptions</h3>
                <ul
                  style={{
                    listStyle: "none",
                    margin: 0,
                    padding: 0,
                    display: "grid",
                    gap: "0.75rem",
                  }}
                >
                  {assumptions.map((a) => (
                    <li
                      key={a.id}
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: 10,
                        padding: "0.85rem",
                        display: "grid",
                        gap: "0.65rem",
                      }}
                    >
                      <div style={{ whiteSpace: "pre-wrap" }}>{a.statement}</div>
                      <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
                        <label className="field" style={{ minWidth: 140, flex: 1 }}>
                          <span>Confidence</span>
                          <select
                            className="select"
                            value={assumptionState[a.id]?.confidence ?? a.confidence}
                            disabled={pending}
                            onChange={(e) =>
                              setAssumptionState((prev) => ({
                                ...prev,
                                [a.id]: {
                                  ...prev[a.id],
                                  confidence: e.target.value as AssumptionConfidence,
                                  status:
                                    prev[a.id]?.status ?? (a.status as AssumptionStatus),
                                },
                              }))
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
                            value={assumptionState[a.id]?.status ?? a.status}
                            disabled={pending}
                            onChange={(e) =>
                              setAssumptionState((prev) => ({
                                ...prev,
                                [a.id]: {
                                  ...prev[a.id],
                                  status: e.target.value as AssumptionStatus,
                                  confidence:
                                    prev[a.id]?.confidence ??
                                    (a.confidence as AssumptionConfidence),
                                },
                              }))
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
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="lesson">Lesson (optional)</label>
              <textarea
                id="lesson"
                rows={3}
                value={lesson}
                onChange={(e) => setLesson(e.target.value)}
                placeholder="Distill one reusable lesson from this decision."
              />
            </div>

            {error ? <p className="error">{error}</p> : null}

            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending || !verdict.trim()}
                onClick={complete}
              >
                {pending ? "Saving…" : "Complete Outcome Review"}
              </button>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { completeOutcomeReviewAction } from "@/app/learning-actions";
import type { AssumptionConfidence, AssumptionStatus } from "@/domain/architect";
import {
  RESULT_VS_EXPECTATION,
  RESULT_VS_EXPECTATION_LABELS,
  type ResultVsExpectation,
} from "@/domain/learning";
import type { LessonView, OutcomeReviewView } from "@/lib/learning";
import type { DecisionRecordView } from "@/lib/record";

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
  record: DecisionRecordView | null;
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
  record,
  initialLessons,
  assumptions,
}: Props) {
  const [resultVsExpectation, setResultVsExpectation] = useState<ResultVsExpectation | "">("");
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
        resultVsExpectation,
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
        <ExpectedVsActual
          record={record}
          actual={initialReview.verdict}
          comparison={initialReview.resultVsExpectation}
          notes={initialReview.notes}
        />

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
            <ExpectedVsActual record={record} actual={null} comparison={null} notes="" />

            <div className="field">
              <label htmlFor="verdict">What actually happened?</label>
              <textarea
                id="verdict"
                rows={4}
                value={verdict}
                onChange={(e) => setVerdict(e.target.value)}
                placeholder="Describe the actual outcome against your expected outcome and success criteria."
              />
            </div>

            <fieldset style={{ border: "none", margin: 0, padding: 0, display: "grid", gap: "0.45rem" }}>
              <legend style={{ fontWeight: 600, marginBottom: "0.25rem" }}>
                Compared with your prediction
              </legend>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                {RESULT_VS_EXPECTATION.map((value) => (
                  <label
                    key={value}
                    style={{
                      display: "flex",
                      gap: "0.4rem",
                      alignItems: "center",
                      padding: "0.45rem 0.7rem",
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="radio"
                      name="result-vs-expectation"
                      value={value}
                      checked={resultVsExpectation === value}
                      onChange={() => setResultVsExpectation(value)}
                    />
                    {RESULT_VS_EXPECTATION_LABELS[value]}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="field">
              <label htmlFor="review-notes">Why did it differ (or not)?</label>
              <textarea
                id="review-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Did the pre-mortem risks happen? Which assumptions held?"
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
                disabled={pending || !verdict.trim() || !resultVsExpectation}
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

function ExpectedVsActual({
  record,
  actual,
  comparison,
  notes,
}: {
  record: DecisionRecordView | null;
  actual: string | null;
  comparison: ResultVsExpectation | null;
  notes: string;
}) {
  const colStyle = {
    border: "1px solid var(--border)",
    borderRadius: 10,
    padding: "0.85rem",
    display: "grid",
    gap: "0.5rem",
    alignContent: "start",
  } as const;
  return (
    <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Expected vs actual</h2>
        {comparison ? <span className="badge">{RESULT_VS_EXPECTATION_LABELS[comparison]}</span> : null}
      </header>
      <div
        style={{
          display: "grid",
          gap: "0.85rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        }}
      >
        <div style={colStyle}>
          <h3 style={{ margin: 0, fontSize: "0.95rem" }}>
            Expected
            {record?.confidencePct !== null && record?.confidencePct !== undefined
              ? ` · ${record.confidencePct}% confident`
              : ""}
          </h3>
          {record?.expectedOutcome ? (
            <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{record.expectedOutcome}</p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              No prediction was recorded for this decision.
            </p>
          )}
          {record?.preMortem ? (
            <>
              <strong style={{ fontSize: "0.85rem" }}>Pre-mortem</strong>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{record.preMortem}</p>
            </>
          ) : null}
          {record?.keyAssumptions.length ? (
            <>
              <strong style={{ fontSize: "0.85rem" }}>Assumptions at decision time</strong>
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {record.keyAssumptions.map((a, i) => (
                  <li key={`${i}-${a.statement.slice(0, 20)}`}>
                    {a.statement}{" "}
                    <span className="muted" style={{ fontSize: "0.85rem" }}>({a.confidence})</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
        <div style={colStyle}>
          <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Actual</h3>
          {actual ? (
            <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{actual}</p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Fill in below.</p>
          )}
          {notes ? (
            <>
              <strong style={{ fontSize: "0.85rem" }}>Why it differed</strong>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{notes}</p>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_SEAT_CHARGES,
  INTERVIEW_STEPS,
  type CouncilSpecDraft,
  type SeatCharge,
  linesFromOptions,
  linesFromStrings,
  normalizeLines,
  optionsFromLines,
} from "@/domain/architect";
import { completeInterviewAction } from "@/app/architect-actions";

type Props = {
  decisionId: string;
  question: string;
  context: string;
  initialDraft?: CouncilSpecDraft | null;
};

export function ArchitectInterview({ decisionId, question, context, initialDraft }: Props) {
  const router = useRouter();
  const [stepIndex, setStepIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [framing, setFraming] = useState(
    initialDraft?.problemFraming || [question, context].filter(Boolean).join("\n\n"),
  );
  const [optionsText, setOptionsText] = useState(
    initialDraft ? linesFromOptions(initialDraft.optionsUnderTest) : "",
  );
  const [constraintsText, setConstraintsText] = useState(
    initialDraft ? linesFromStrings(initialDraft.constraints) : "",
  );
  const [criteriaText, setCriteriaText] = useState(
    initialDraft ? linesFromStrings(initialDraft.successCriteria) : "",
  );
  const [seats, setSeats] = useState<SeatCharge[]>(
    initialDraft?.seatCharges?.length
      ? initialDraft.seatCharges.map((s) => ({ ...s }))
      : DEFAULT_SEAT_CHARGES.map((s) => ({ ...s })),
  );

  const step = INTERVIEW_STEPS[stepIndex];
  const isLast = stepIndex === INTERVIEW_STEPS.length - 1;

  const draft: CouncilSpecDraft = useMemo(
    () => ({
      problemFraming: framing,
      optionsUnderTest: optionsFromLines(optionsText),
      constraints: normalizeLines(constraintsText),
      successCriteria: normalizeLines(criteriaText),
      criterionWeights: initialDraft?.criterionWeights ?? {},
      seatCharges: seats,
    }),
    [framing, optionsText, constraintsText, criteriaText, seats, initialDraft],
  );

  function validateCurrentStep(): string | null {
    if (step.id === "framing" && !framing.trim()) {
      return "Add a problem framing before continuing.";
    }
    if (step.id === "options" && draft.optionsUnderTest.length === 0) {
      return "Add at least one option (one per line).";
    }
    if (step.id === "criteria" && draft.successCriteria.length === 0) {
      return "Add at least one success criterion (one per line).";
    }
    if (step.id === "seats" && seats.some((s) => !s.charge.trim())) {
      return "Every seat needs a charge.";
    }
    return null;
  }

  function goNext() {
    const problem = validateCurrentStep();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setStepIndex((i) => Math.min(i + 1, INTERVIEW_STEPS.length - 1));
  }

  function goBack() {
    setError(null);
    setStepIndex((i) => Math.max(i - 1, 0));
  }

  function submit() {
    const problem = validateCurrentStep();
    if (problem) {
      setError(problem);
      return;
    }
    startTransition(async () => {
      const result = await completeInterviewAction(decisionId, draft);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.push(`/decisions/${decisionId}/specification`);
      router.refresh();
    });
  }

  return (
    <section className="card" style={{ display: "grid", gap: "1.15rem" }}>
      <header>
        <p className="muted" style={{ margin: 0, fontSize: "0.8rem", letterSpacing: "0.06em" }}>
          ARCHITECT INTERVIEW · STEP {stepIndex + 1} OF {INTERVIEW_STEPS.length}
        </p>
        <h2 style={{ margin: "0.35rem 0 0.25rem", fontSize: "1.25rem" }}>{step.title}</h2>
        <p className="muted" style={{ margin: 0 }}>
          {step.prompt}
        </p>
      </header>

      <div
        style={{
          display: "flex",
          gap: "0.35rem",
          flexWrap: "wrap",
        }}
        aria-hidden
      >
        {INTERVIEW_STEPS.map((s, i) => (
          <span
            key={s.id}
            style={{
              width: 28,
              height: 6,
              borderRadius: 999,
              background: i <= stepIndex ? "var(--accent)" : "var(--border)",
            }}
          />
        ))}
      </div>

      {step.id === "framing" ? (
        <div className="field">
          <label htmlFor="framing">Problem framing</label>
          <textarea
            id="framing"
            rows={7}
            value={framing}
            onChange={(e) => setFraming(e.target.value)}
            placeholder="What is being decided, why now, and what success looks like at a high level?"
          />
        </div>
      ) : null}

      {step.id === "options" ? (
        <div className="field">
          <label htmlFor="options">Options under test (one per line)</label>
          <textarea
            id="options"
            rows={7}
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
            placeholder={"Stay in current office\nRelocate to suburb\nHybrid / co-working"}
          />
        </div>
      ) : null}

      {step.id === "constraints" ? (
        <div className="field">
          <label htmlFor="constraints">Constraints (one per line, optional)</label>
          <textarea
            id="constraints"
            rows={6}
            value={constraintsText}
            onChange={(e) => setConstraintsText(e.target.value)}
            placeholder={"Budget under $X\nMust decide within 90 days"}
          />
        </div>
      ) : null}

      {step.id === "criteria" ? (
        <div className="field">
          <label htmlFor="criteria">Success criteria (one per line)</label>
          <textarea
            id="criteria"
            rows={6}
            value={criteriaText}
            onChange={(e) => setCriteriaText(e.target.value)}
            placeholder={"Retention stays above target\nCommute burden does not rise"}
          />
        </div>
      ) : null}

      {step.id === "seats" ? (
        <div style={{ display: "grid", gap: "0.85rem" }}>
          {seats.map((seat, index) => (
            <div key={seat.seatKey} className="field">
              <label htmlFor={`seat-${seat.seatKey}`}>
                {seat.label} ({seat.seatKey})
              </label>
              <textarea
                id={`seat-${seat.seatKey}`}
                rows={3}
                value={seat.charge}
                onChange={(e) => {
                  const next = seats.map((s, i) =>
                    i === index ? { ...s, charge: e.target.value } : s,
                  );
                  setSeats(next);
                }}
              />
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setSeats(DEFAULT_SEAT_CHARGES.map((s) => ({ ...s })))}
          >
            Reset to default seats
          </button>
        </div>
      ) : null}

      {step.id === "review" ? (
        <div style={{ display: "grid", gap: "0.85rem" }}>
          <ReviewBlock title="Problem framing" body={draft.problemFraming || "—"} />
          <ReviewBlock
            title="Options"
            body={
              draft.optionsUnderTest.length
                ? draft.optionsUnderTest.map((o) => `• ${o.label}`).join("\n")
                : "—"
            }
          />
          <ReviewBlock
            title="Constraints"
            body={
              draft.constraints.length
                ? draft.constraints.map((c) => `• ${c}`).join("\n")
                : "None listed"
            }
          />
          <ReviewBlock
            title="Success criteria"
            body={
              draft.successCriteria.length
                ? draft.successCriteria.map((c) => `• ${c}`).join("\n")
                : "—"
            }
          />
          <ReviewBlock
            title="Seat charges"
            body={draft.seatCharges.map((s) => `${s.label}: ${s.charge}`).join("\n\n")}
          />
          <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
            Saving creates a draft Council Specification and moves this Decision to{" "}
            <strong style={{ color: "var(--text)" }}>specifying</strong>.
          </p>
        </div>
      ) : null}

      {error ? <p className="error">{error}</p> : null}

      <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
        <button type="button" className="btn btn-ghost" onClick={goBack} disabled={stepIndex === 0 || pending}>
          Back
        </button>
        {!isLast ? (
          <button type="button" className="btn btn-primary" onClick={goNext} disabled={pending}>
            Continue
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={submit} disabled={pending}>
            {pending ? "Saving draft…" : "Save draft specification"}
          </button>
        )}
      </div>

    </section>
  );
}

function ReviewBlock({ title, body }: { title: string; body: string }) {
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: 10,
        padding: "0.75rem 0.85rem",
        background: "var(--bg)",
      }}
    >
      <div className="muted" style={{ fontSize: "0.8rem", marginBottom: 4 }}>
        {title}
      </div>
      <div style={{ whiteSpace: "pre-wrap" }}>{body}</div>
    </div>
  );
}

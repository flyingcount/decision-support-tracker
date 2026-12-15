"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  type CouncilSpecDraft,
  type SeatCharge,
  MAX_CRITERION_WEIGHT,
  MIN_CRITERION_WEIGHT,
  assessSpecReadiness,
  normalizeCriterionWeights,
  weightFor,
  linesFromOptions,
  linesFromStrings,
  normalizeLines,
  optionsFromLines,
} from "@/domain/architect";
import { updateSpecificationAction } from "@/app/architect-actions";

type Props = {
  decisionId: string;
  initialDraft: CouncilSpecDraft;
  editable: boolean;
};

export function SpecificationEditor({ decisionId, initialDraft, editable }: Props) {
  const [framing, setFraming] = useState(initialDraft.problemFraming);
  const [optionsText, setOptionsText] = useState(linesFromOptions(initialDraft.optionsUnderTest));
  const [constraintsText, setConstraintsText] = useState(linesFromStrings(initialDraft.constraints));
  const [criteriaText, setCriteriaText] = useState(linesFromStrings(initialDraft.successCriteria));
  const [weights, setWeights] = useState<Record<string, number>>(initialDraft.criterionWeights);
  const [seats, setSeats] = useState<SeatCharge[]>(initialDraft.seatCharges.map((s) => ({ ...s })));
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const draft: CouncilSpecDraft = {
    problemFraming: framing,
    optionsUnderTest: optionsFromLines(optionsText),
    constraints: normalizeLines(constraintsText),
    successCriteria: normalizeLines(criteriaText),
    criterionWeights: normalizeCriterionWeights(normalizeLines(criteriaText), weights),
    seatCharges: seats,
  };
  const totalWeight = draft.successCriteria.reduce(
    (sum, c) => sum + weightFor(c, draft.criterionWeights),
    0,
  );
  const readiness = assessSpecReadiness(draft);

  function save() {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      const result = await updateSpecificationAction(decisionId, draft);
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage("Specification saved.");
    });
  }

  return (
    <section className="card" style={{ display: "grid", gap: "1rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Council Specification</h2>
          <p className="muted" style={{ margin: "0.35rem 0 0" }}>
            Authoritative pre-deliberation artifact for this Decision.
          </p>
        </div>
        <div>
          {readiness.ready ? (
            <span className="badge" style={{ background: "rgba(62, 207, 142, 0.14)", color: "var(--ok)", borderColor: "color-mix(in srgb, var(--ok) 35%, transparent)" }}>
              Ready for deliberation
            </span>
          ) : (
            <span className="badge" style={{ background: "rgba(230, 184, 77, 0.14)", color: "var(--warn)", borderColor: "color-mix(in srgb, var(--warn) 35%, transparent)" }}>
              Missing: {readiness.missing.join(", ")}
            </span>
          )}
        </div>
      </header>

      {!editable ? (
        <p className="muted" style={{ margin: 0 }}>
          Specification is locked after deliberation starts (input snapshot).
        </p>
      ) : null}

      <div className="field">
        <label htmlFor="spec-framing">Problem framing</label>
        <textarea
          id="spec-framing"
          rows={5}
          value={framing}
          disabled={!editable}
          onChange={(e) => setFraming(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="spec-options">Options under test (one per line)</label>
        <textarea
          id="spec-options"
          rows={5}
          value={optionsText}
          disabled={!editable}
          onChange={(e) => setOptionsText(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="spec-constraints">Constraints (one per line)</label>
        <textarea
          id="spec-constraints"
          rows={4}
          value={constraintsText}
          disabled={!editable}
          onChange={(e) => setConstraintsText(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="spec-criteria">Success criteria (one per line)</label>
        <textarea
          id="spec-criteria"
          rows={4}
          value={criteriaText}
          disabled={!editable}
          onChange={(e) => setCriteriaText(e.target.value)}
        />
      </div>

      {draft.successCriteria.length > 0 ? (
        <div style={{ display: "grid", gap: "0.5rem" }}>
          <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Criterion weights</h3>
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            1 = minor, 5 = critical. Assessment scores each option per criterion and the overall
            score is the weighted average of these.
          </p>
          {draft.successCriteria.map((criterion) => {
            const weight = weightFor(criterion, draft.criterionWeights);
            return (
              <label
                key={criterion}
                style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}
              >
                <input
                  type="range"
                  min={MIN_CRITERION_WEIGHT}
                  max={MAX_CRITERION_WEIGHT}
                  step={1}
                  value={weight}
                  disabled={!editable}
                  aria-label={`Weight for ${criterion}`}
                  onChange={(e) =>
                    setWeights((prev) => ({ ...prev, [criterion]: Number(e.target.value) }))
                  }
                />
                <span className="badge">{weight}</span>
                <span style={{ flex: 1, minWidth: 160 }}>{criterion}</span>
                <span className="muted" style={{ fontSize: "0.8rem" }}>
                  {totalWeight ? Math.round((weight / totalWeight) * 100) : 0}% of overall
                </span>
              </label>
            );
          })}
        </div>
      ) : null}

      <div style={{ display: "grid", gap: "0.75rem" }}>
        <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Seat charges</h3>
        {seats.map((seat, index) => (
          <div key={seat.seatKey} className="field">
            <label htmlFor={`spec-seat-${seat.seatKey}`}>
              {seat.label} ({seat.seatKey})
            </label>
            <textarea
              id={`spec-seat-${seat.seatKey}`}
              rows={3}
              value={seat.charge}
              disabled={!editable}
              onChange={(e) => {
                const next = seats.map((s, i) =>
                  i === index ? { ...s, charge: e.target.value } : s,
                );
                setSeats(next);
              }}
            />
          </div>
        ))}
      </div>

      {error ? <p className="error">{error}</p> : null}
      {message ? <p style={{ margin: 0, color: "var(--ok)" }}>{message}</p> : null}

      {editable ? (
        <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="btn btn-primary" onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save specification"}
          </button>
          {!readiness.ready ? (
            <span className="muted" style={{ fontSize: "0.85rem" }}>
              Deliberation start is blocked until critical fields are filled.
            </span>
          ) : (
            <Link href={`/decisions/${decisionId}/deliberation`} className="btn btn-ghost">
              Go to deliberation
            </Link>
          )}
        </div>
      ) : (
        <div>
          <Link href={`/decisions/${decisionId}/deliberation`} className="btn btn-primary">
            Open deliberation
          </Link>
        </div>
      )}
    </section>
  );
}

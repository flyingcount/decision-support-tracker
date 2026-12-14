import Link from "next/link";
import type { CSSProperties } from "react";

const STEPS = [
  { key: "decision", label: "Decision", href: (id: string) => `/decisions/${id}` },
  { key: "interview", label: "Interview", href: (id: string) => `/decisions/${id}/interview` },
  { key: "specification", label: "Specification", href: (id: string) => `/decisions/${id}/specification` },
  { key: "deliberation", label: "Deliberation", href: (id: string) => `/decisions/${id}/deliberation` },
  { key: "assessment", label: "Assessment", href: (id: string) => `/decisions/${id}/assessment` },
  { key: "record", label: "Record", href: (id: string) => `/decisions/${id}/record` },
  { key: "review", label: "Review", href: (id: string) => `/decisions/${id}/review` },
] as const;

export type JourneyStep = (typeof STEPS)[number]["key"];

type Props = {
  decisionId: string;
  current: JourneyStep;
  status: string;
};

function stepState(key: JourneyStep, status: string, current: JourneyStep) {
  if (key === current) return "current";
  const order: JourneyStep[] = [
    "decision",
    "interview",
    "specification",
    "deliberation",
    "assessment",
    "record",
    "review",
  ];
  const statusGate: Record<string, number> = {
    draft: 0,
    specifying: 2,
    deliberating: 3,
    assessing: 4,
    decided: 5,
    reviewed: 6,
    abandoned: 0,
  };
  const reached = statusGate[status] ?? 0;
  const index = order.indexOf(key);
  if (index <= reached) return "done";
  return "upcoming";
}

export function DecisionJourney({ decisionId, current, status }: Props) {
  return (
    <nav aria-label="Decision journey" style={{ marginBottom: "1.5rem" }}>
      <ol
        style={{
          listStyle: "none",
          margin: 0,
          padding: 0,
          display: "flex",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}
      >
        {STEPS.map((step) => {
          const state = stepState(step.key, status, current);
          const style: CSSProperties = {
            display: "inline-flex",
            alignItems: "center",
            padding: "0.35rem 0.7rem",
            borderRadius: 999,
            fontSize: "0.78rem",
            fontWeight: 600,
            border: "1px solid var(--border)",
            background: state === "current" ? "var(--accent-soft)" : "transparent",
            color:
              state === "current"
                ? "var(--accent)"
                : state === "done"
                  ? "var(--text)"
                  : "var(--muted)",
            opacity: step.href ? 1 : 0.65,
          };

          if (
            step.href &&
            (state === "done" ||
              state === "current" ||
              step.key === "interview" ||
              step.key === "specification" ||
              step.key === "deliberation" ||
              step.key === "assessment" ||
              step.key === "record" ||
              step.key === "review" ||
              step.key === "decision")
          ) {
            return (
              <li key={step.key}>
                <Link href={step.href(decisionId)} style={style} aria-current={state === "current" ? "step" : undefined}>
                  {step.label}
                </Link>
              </li>
            );
          }

          return (
            <li key={step.key}>
              <span style={style}>{step.label}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

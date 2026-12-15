import Link from "next/link";
import type { CalibrationSummary } from "@/domain/learning";
import type { ClassifiedDueReview } from "@/domain/review-schedule";
import type { PastLessonView } from "@/lib/learning";

function dueLabel(item: ClassifiedDueReview): string {
  if (item.daysUntil < 0) {
    const n = -item.daysUntil;
    return `${n} day${n === 1 ? "" : "s"} overdue`;
  }
  if (item.daysUntil === 0) return "due today";
  return `due in ${item.daysUntil} day${item.daysUntil === 1 ? "" : "s"}`;
}

function stateColor(state: ClassifiedDueReview["state"]): string {
  if (state === "overdue") return "var(--danger)";
  if (state === "due_soon") return "var(--warn)";
  return "var(--muted)";
}

export function DueReviewsCard({ items }: { items: ClassifiedDueReview[] }) {
  return (
    <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
      <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Due for review</h2>
      {items.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          Nothing scheduled. Each decision record sets a review date.
        </p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "0.5rem" }}>
          {items.map((item) => (
            <li key={item.decisionId}>
              <Link
                href={`/decisions/${item.decisionId}/review`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "1rem",
                  alignItems: "center",
                  padding: "0.65rem 0.8rem",
                  borderRadius: 10,
                  border: "1px solid var(--border)",
                  background: "var(--bg)",
                }}
              >
                <span style={{ fontWeight: 600 }}>{item.question}</span>
                <span
                  className="badge"
                  style={{
                    color: stateColor(item.state),
                    borderColor: `color-mix(in srgb, ${stateColor(item.state)} 35%, transparent)`,
                    whiteSpace: "nowrap",
                  }}
                >
                  {dueLabel(item)} · {item.reviewDueAt}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CalibrationCard({ summary }: { summary: CalibrationSummary }) {
  if (summary.reviewed === 0) return null;
  return (
    <section className="card" style={{ display: "grid", gap: "0.5rem" }}>
      <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Calibration</h2>
      <p style={{ margin: 0 }}>
        {summary.reviewed} reviewed decision{summary.reviewed === 1 ? "" : "s"}:{" "}
        <strong>{summary.better}</strong> better, <strong>{summary.asExpected}</strong> as expected,{" "}
        <strong>{summary.worse}</strong> worse than predicted.
      </p>
      {summary.averageConfidencePct !== null && summary.metOrBeatPct !== null ? (
        <p className="muted" style={{ margin: 0 }}>
          Your average stated confidence was {summary.averageConfidencePct}%; outcomes met or beat
          the prediction {summary.metOrBeatPct}% of the time.
          {summary.averageConfidencePct - summary.metOrBeatPct >= 15
            ? " You may be overconfident."
            : summary.metOrBeatPct - summary.averageConfidencePct >= 15
              ? " You may be underconfident."
              : ""}
        </p>
      ) : null}
    </section>
  );
}

export function PastLessonsCard({
  lessons,
  title = "Lessons from past decisions",
}: {
  lessons: PastLessonView[];
  title?: string;
}) {
  if (lessons.length === 0) return null;
  return (
    <section className="card" style={{ display: "grid", gap: "0.6rem" }}>
      <h2 style={{ margin: 0, fontSize: "1.1rem" }}>{title}</h2>
      <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.5rem" }}>
        {lessons.map((l) => (
          <li key={l.id}>
            <span style={{ whiteSpace: "pre-wrap" }}>{l.body}</span>{" "}
            <Link href={`/decisions/${l.decisionId}/review`} className="muted" style={{ fontSize: "0.85rem" }}>
              — {l.question}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

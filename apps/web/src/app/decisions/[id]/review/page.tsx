import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DecisionJourney } from "@/components/decision-journey";
import { OutcomeReviewPanel } from "@/components/outcome-review-panel";
import { canCompleteOutcomeReview } from "@/domain/learning";
import { listAssumptionsForOperator } from "@/lib/architect";
import { getSession } from "@/lib/auth";
import {
  getOutcomeReviewForOperator,
  listLessonsForOperator,
} from "@/lib/learning";
import { getDecisionForOperator } from "@/lib/decisions";
import { getDecisionRecordForOperator } from "@/lib/record";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function OutcomeReviewPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { id } = await params;
  const decision = await getDecisionForOperator(id, session.id);
  if (!decision) notFound();

  const record = await getDecisionRecordForOperator(id, session.id);
  const review = await getOutcomeReviewForOperator(id, session.id);
  const lessons = (await listLessonsForOperator(id, session.id)) ?? [];
  const assumptionBundle = await listAssumptionsForOperator(id, session.id);

  const canComplete =
    !review && canCompleteOutcomeReview(decision.status) && Boolean(record);

  let blockedReason: string | null = null;
  if (review) {
    blockedReason = null;
  } else if (!record) {
    blockedReason = "Create a DecisionRecord before completing Outcome Review.";
  } else if (decision.status !== "decided") {
    blockedReason = `Outcome Review cannot be completed from status ${decision.status}.`;
  }

  return (
    <main className="shell">
      <p style={{ marginBottom: "1rem" }}>
        <Link href={`/decisions/${id}`} className="muted">
          ← Decision
        </Link>
        {" · "}
        <Link href={`/decisions/${id}/record`} className="muted">
          Record
        </Link>
      </p>
      <DecisionJourney decisionId={id} current="review" status={decision.status} />
      <header style={{ marginBottom: "1.25rem" }}>
        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            alignItems: "center",
            marginBottom: "0.5rem",
            flexWrap: "wrap",
          }}
        >
          <span className="badge">{decision.status}</span>
          {review ? (
            <span
              className="badge"
              style={{
                color: "var(--ok)",
                borderColor: "color-mix(in srgb, var(--ok) 35%, transparent)",
                background: "color-mix(in srgb, var(--ok) 14%, transparent)",
              }}
            >
              reviewed
            </span>
          ) : null}
        </div>
        <h1 style={{ margin: 0, fontSize: "1.65rem" }}>Outcome Review</h1>
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          {decision.question}
        </p>
      </header>

      <OutcomeReviewPanel
        decisionId={id}
        canComplete={canComplete}
        blockedReason={blockedReason}
        initialReview={review}
        record={record}
        initialLessons={lessons}
        assumptions={(assumptionBundle?.assumptions ?? []).map((a) => ({
          id: a.id,
          statement: a.statement,
          confidence: a.confidence,
          status: a.status,
        }))}
      />
    </main>
  );
}

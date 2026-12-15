import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DecisionJourney } from "@/components/decision-journey";
import { RecordPanel } from "@/components/record-panel";
import { getLatestAssessmentForDecision } from "@/lib/assessment";
import { getSpecificationForOperator, listAssumptionsForOperator } from "@/lib/architect";
import { defaultReviewDate, todayIso } from "@/domain/review-schedule";
import { getSession } from "@/lib/auth";
import { canCreateDecisionRecord } from "@/domain/record";
import { getDecisionRecordForOperator } from "@/lib/record";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function RecordPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { id } = await params;
  const bundle = await getSpecificationForOperator(id, session.id);
  if (!bundle) notFound();

  if (!bundle.specification) {
    redirect(`/decisions/${id}/interview`);
  }

  const assessment = await getLatestAssessmentForDecision(id, session.id);
  const record = await getDecisionRecordForOperator(id, session.id);
  const assumptionBundle = await listAssumptionsForOperator(id, session.id);
  const today = todayIso();

  const canCreate =
    !record &&
    canCreateDecisionRecord({
      decisionStatus: bundle.decision.status,
      assessmentStatus: assessment?.status,
    });

  let blockedReason: string | null = null;
  if (record) {
    blockedReason = null;
  } else if (!assessment || assessment.status !== "completed") {
    blockedReason =
      "Completed AssessmentReport is required before creating a DecisionRecord.";
  } else if (bundle.decision.status !== "assessing") {
    blockedReason = `DecisionRecord cannot be created from status ${bundle.decision.status}.`;
  }

  return (
    <main className="shell">
      <p style={{ marginBottom: "1rem" }}>
        <Link href={`/decisions/${id}`} className="muted">
          ← Decision
        </Link>
        {" · "}
        <Link href={`/decisions/${id}/assessment`} className="muted">
          Assessment
        </Link>
        {bundle.decision.status === "decided" || bundle.decision.status === "reviewed" ? (
          <>
            {" · "}
            <Link href={`/decisions/${id}/review`} className="muted">
              Outcome Review
            </Link>
          </>
        ) : null}
      </p>
      <DecisionJourney decisionId={id} current="record" status={bundle.decision.status} />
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
          <span className="badge">{bundle.decision.status}</span>
          {record ? (
            <span
              className="badge"
              style={{
                color: "var(--ok)",
                borderColor: "color-mix(in srgb, var(--ok) 35%, transparent)",
                background: "color-mix(in srgb, var(--ok) 14%, transparent)",
              }}
            >
              recorded
            </span>
          ) : null}
        </div>
        <h1 style={{ margin: 0, fontSize: "1.65rem" }}>Decision Record</h1>
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          {bundle.decision.question}
        </p>
      </header>

      <RecordPanel
        decisionId={id}
        options={bundle.draft.optionsUnderTest}
        canCreate={canCreate}
        blockedReason={blockedReason}
        initialRecord={record}
        currentAssumptions={(assumptionBundle?.assumptions ?? []).map((a) => ({
          statement: a.statement,
          confidence: a.confidence,
          status: a.status,
        }))}
        today={today}
        defaultReviewDate={defaultReviewDate(today)}
      />
    </main>
  );
}

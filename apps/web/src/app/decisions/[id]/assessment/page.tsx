import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AssessmentPanel } from "@/components/assessment-panel";
import { DecisionJourney } from "@/components/decision-journey";
import { getLatestAssessmentForDecision } from "@/lib/assessment";
import { getSpecificationForOperator } from "@/lib/architect";
import { getSession } from "@/lib/auth";
import { getLatestDeliberationForDecision } from "@/lib/deliberation";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function AssessmentPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { id } = await params;
  const bundle = await getSpecificationForOperator(id, session.id);
  if (!bundle) notFound();

  if (!bundle.specification) {
    redirect(`/decisions/${id}/interview`);
  }

  const deliberation = await getLatestDeliberationForDecision(id, session.id);
  const assessment = await getLatestAssessmentForDecision(id, session.id);

  const deliberationReady =
    deliberation &&
    (deliberation.status === "completed" || deliberation.status === "failed");
  const statusOk = ["deliberating", "assessing"].includes(bundle.decision.status);
  const canStart =
    Boolean(deliberationReady) && statusOk && assessment?.status !== "running";

  let blockedReason: string | null = null;
  if (!deliberation) {
    blockedReason = "Complete deliberation first — Assessment needs a DeliberationReport.";
  } else if (deliberation.status === "running" || deliberation.status === "pending") {
    blockedReason = "Wait for deliberation to finish before running assessment.";
  } else if (!statusOk) {
    blockedReason = `Assessment cannot be started from status ${bundle.decision.status}.`;
  }

  return (
    <main className="shell">
      <p style={{ marginBottom: "1rem" }}>
        <Link href={`/decisions/${id}`} className="muted">
          ← Decision
        </Link>
        {" · "}
        <Link href={`/decisions/${id}/deliberation`} className="muted">
          Deliberation
        </Link>
      </p>
      <DecisionJourney decisionId={id} current="assessment" status={bundle.decision.status} />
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
          {assessment?.readyToDecide ? (
            <span
              className="badge"
              style={{
                color: "var(--ok)",
                borderColor: "color-mix(in srgb, var(--ok) 35%, transparent)",
                background: "color-mix(in srgb, var(--ok) 14%, transparent)",
              }}
            >
              ready to decide
            </span>
          ) : null}
        </div>
        <h1 style={{ margin: 0, fontSize: "1.65rem" }}>Assessment Report</h1>
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          {bundle.decision.question}
        </p>
      </header>

      <AssessmentPanel
        decisionId={id}
        canStart={canStart}
        blockedReason={blockedReason}
        initialReport={assessment}
      />
    </main>
  );
}

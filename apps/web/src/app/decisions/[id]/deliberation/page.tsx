import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DecisionJourney } from "@/components/decision-journey";
import { DeliberationPanel } from "@/components/deliberation-panel";
import { assessSpecReadiness } from "@/domain/architect";
import { getSpecificationForOperator } from "@/lib/architect";
import { getSession } from "@/lib/auth";
import { getLatestDeliberationForDecision } from "@/lib/deliberation";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function DeliberationPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { id } = await params;
  const bundle = await getSpecificationForOperator(id, session.id);
  if (!bundle) notFound();

  if (!bundle.specification) {
    redirect(`/decisions/${id}/interview`);
  }

  const report = await getLatestDeliberationForDecision(id, session.id);
  const readiness = bundle.readiness;
  const canStart =
    readiness.ready &&
    ["draft", "specifying", "deliberating", "assessing"].includes(bundle.decision.status) &&
    report?.status !== "running";

  return (
    <main className="shell">
      <p style={{ marginBottom: "1rem" }}>
        <Link href={`/decisions/${id}`} className="muted">
          ← Decision
        </Link>
      </p>
      <DecisionJourney decisionId={id} current="deliberation" status={bundle.decision.status} />
      <header style={{ marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "0.5rem" }}>
          <span className="badge">{bundle.decision.status}</span>
        </div>
        <h1 style={{ margin: 0, fontSize: "1.65rem" }}>Deliberation Report</h1>
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          {bundle.decision.question}
        </p>
      </header>

      <DeliberationPanel
        decisionId={id}
        canStart={canStart}
        readinessMissing={readiness.ready ? [] : readiness.missing}
        initialReport={report}
      />

      {!readiness.ready ? (
        <p className="muted" style={{ marginTop: "1rem" }}>
          Complete the{" "}
          <Link href={`/decisions/${id}/specification`} style={{ color: "var(--accent)" }}>
            Council Specification
          </Link>{" "}
          first ({assessSpecReadiness(bundle.draft).missing.join(", ")}).
        </p>
      ) : null}
    </main>
  );
}

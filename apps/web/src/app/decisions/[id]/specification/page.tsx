import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AssumptionsPanel } from "@/components/assumptions-panel";
import { DecisionJourney } from "@/components/decision-journey";
import { SpecificationEditor } from "@/components/specification-editor";
import { getSpecificationForOperator, listAssumptionsForOperator } from "@/lib/architect";
import { getSession } from "@/lib/auth";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function SpecificationPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { id } = await params;
  const bundle = await getSpecificationForOperator(id, session.id);
  if (!bundle) notFound();

  if (!bundle.specification) {
    redirect(`/decisions/${id}/interview`);
  }

  const assumptionBundle = await listAssumptionsForOperator(id, session.id);
  if (!assumptionBundle) notFound();

  return (
    <main className="shell">
      <p style={{ marginBottom: "1rem" }}>
        <Link href={`/decisions/${id}`} className="muted">
          ← Decision
        </Link>
      </p>
      <DecisionJourney decisionId={id} current="specification" status={bundle.decision.status} />
      <header style={{ marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "0.5rem" }}>
          <span className="badge">{bundle.decision.status}</span>
        </div>
        <h1 style={{ margin: 0, fontSize: "1.65rem" }}>Council Specification</h1>
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          {bundle.decision.question}
        </p>
      </header>

      <div style={{ display: "grid", gap: "1.25rem" }}>
        <SpecificationEditor
          decisionId={id}
          initialDraft={bundle.draft}
          editable={bundle.editable}
        />
        <AssumptionsPanel
          decisionId={id}
          initialAssumptions={assumptionBundle.assumptions.map((a) => ({
            id: a.id,
            statement: a.statement,
            confidence: a.confidence,
            status: a.status,
          }))}
          editable={assumptionBundle.editable}
          learningEditable={assumptionBundle.learningEditable}
        />
      </div>
    </main>
  );
}

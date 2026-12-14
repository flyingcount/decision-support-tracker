import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArchitectInterview } from "@/components/architect-interview";
import { DecisionJourney } from "@/components/decision-journey";
import { canEditSpecification } from "@/domain/architect";
import { getSpecificationForOperator } from "@/lib/architect";
import { getSession } from "@/lib/auth";
import { listRecentLessonsForOperator } from "@/lib/learning";
import { PastLessonsCard } from "@/components/review-widgets";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function ArchitectInterviewPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { id } = await params;
  const bundle = await getSpecificationForOperator(id, session.id);
  if (!bundle) notFound();

  const { decision, specification, draft } = bundle;
  const locked = !canEditSpecification(decision.status);
  const pastLessons = locked
    ? []
    : await listRecentLessonsForOperator(session.id, { limit: 5, excludeDecisionId: id });

  return (
    <main className="shell">
      <p style={{ marginBottom: "1rem" }}>
        <Link href={`/decisions/${id}`} className="muted">
          ← Decision
        </Link>
      </p>
      <DecisionJourney decisionId={id} current="interview" status={decision.status} />
      <header style={{ marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "0.5rem" }}>
          <span className="badge">{decision.status}</span>
        </div>
        <h1 style={{ margin: 0, fontSize: "1.65rem" }}>Architect Interview</h1>
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          {decision.question}
        </p>
      </header>

      {locked ? (
        <section className="card">
          <p style={{ marginTop: 0 }}>
            Interview is locked because this Decision has left the specifying stage.
          </p>
          <Link href={`/decisions/${id}/specification`} className="btn btn-primary">
            View specification
          </Link>
        </section>
      ) : (
        <>
        <div style={{ marginBottom: "1.25rem" }}>
          <PastLessonsCard lessons={pastLessons} />
        </div>
        <ArchitectInterview
          decisionId={id}
          question={decision.question}
          context={decision.context}
          initialDraft={specification ? draft : null}
        />
        </>
      )}
    </main>
  );
}

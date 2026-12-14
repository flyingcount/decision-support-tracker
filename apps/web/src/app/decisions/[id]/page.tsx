import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DecisionJourney } from "@/components/decision-journey";
import { getSpecificationForOperator } from "@/lib/architect";
import { getSession } from "@/lib/auth";
import { getDecisionForOperator } from "@/lib/decisions";
import { assessSpecReadiness } from "@/domain/architect";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function DecisionDetailPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { id } = await params;
  const decision = await getDecisionForOperator(id, session.id);
  if (!decision) notFound();

  const bundle = await getSpecificationForOperator(id, session.id);
  const hasSpec = Boolean(bundle?.specification);
  const readiness = bundle ? bundle.readiness : assessSpecReadiness({
    problemFraming: "",
    optionsUnderTest: [],
    constraints: [],
    successCriteria: [],
    criterionWeights: {},
    seatCharges: [],
  });

  return (
    <main className="shell">
      <p style={{ marginBottom: "1rem" }}>
        <Link href="/decisions" className="muted">
          ← All decisions
        </Link>
      </p>
      <DecisionJourney decisionId={id} current="decision" status={decision.status} />
      <header style={{ marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "0.5rem" }}>
          <span className="badge">{decision.status}</span>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            {decision.id}
          </span>
        </div>
        <h1 style={{ margin: 0, fontSize: "1.85rem" }}>{decision.question}</h1>
      </header>
      <section className="card" style={{ marginBottom: "1rem" }}>
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Context</h2>
        <p style={{ marginBottom: 0, whiteSpace: "pre-wrap" }}>
          {decision.context || "No context provided."}
        </p>
      </section>

      <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
        <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Architect</h2>
        {!hasSpec ? (
          <>
            <p className="muted" style={{ margin: 0 }}>
              Next: complete a guided Architect Interview to draft a Council Specification.
            </p>
            <div>
              <Link href={`/decisions/${id}/interview`} className="btn btn-primary">
                Start Architect Interview
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              Draft specification is available.{" "}
              {readiness.ready
                ? "Critical fields are complete — deliberation can start."
                : `Still missing: ${readiness.missing.join(", ")}.`}
            </p>
            <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
              <Link href={`/decisions/${id}/specification`} className="btn btn-primary">
                Open specification
              </Link>
              {readiness.ready ? (
                <Link href={`/decisions/${id}/deliberation`} className="btn btn-ghost">
                  Deliberation
                </Link>
              ) : null}
              {["deliberating", "assessing", "decided", "reviewed"].includes(decision.status) ? (
                <Link href={`/decisions/${id}/assessment`} className="btn btn-ghost">
                  Assessment
                </Link>
              ) : null}
              {decision.status === "assessing" ? (
                <Link href={`/decisions/${id}/record`} className="btn btn-ghost">
                  Record
                </Link>
              ) : null}
              {decision.status === "decided" || decision.status === "reviewed" ? (
                <>
                  <Link href={`/decisions/${id}/record`} className="btn btn-ghost">
                    Record
                  </Link>
                  <Link href={`/decisions/${id}/review`} className="btn btn-ghost">
                    Outcome Review
                  </Link>
                </>
              ) : null}
              {decision.status === "draft" || decision.status === "specifying" ? (
                <Link href={`/decisions/${id}/interview`} className="btn btn-ghost">
                  Re-run interview
                </Link>
              ) : null}
            </div>
          </>
        )}
      </section>
    </main>
  );
}

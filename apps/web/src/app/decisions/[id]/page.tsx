import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getDecisionForOperator } from "@/lib/decisions";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function DecisionDetailPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { id } = await params;
  const decision = await getDecisionForOperator(id, session.id);
  if (!decision) notFound();

  return (
    <main className="shell">
      <p style={{ marginBottom: "1rem" }}>
        <Link href="/decisions" className="muted">
          ← All decisions
        </Link>
      </p>
      <header style={{ marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "0.5rem" }}>
          <span className="badge">{decision.status}</span>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            {decision.id}
          </span>
        </div>
        <h1 style={{ margin: 0, fontSize: "1.85rem" }}>{decision.question}</h1>
      </header>
      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Context</h2>
        <p style={{ marginBottom: 0, whiteSpace: "pre-wrap" }}>
          {decision.context || "No context provided."}
        </p>
      </section>
      <p className="muted" style={{ marginTop: "1.25rem", fontSize: "0.9rem" }}>
        Architect Interview and later spine steps arrive in M2–M5.
      </p>
    </main>
  );
}

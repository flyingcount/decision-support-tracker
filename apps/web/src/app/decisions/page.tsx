import Link from "next/link";
import { redirect } from "next/navigation";
import { CreateDecisionForm } from "@/components/create-decision-form";
import { FakeJobButton } from "@/components/fake-job-button";
import { signOutAction } from "@/app/actions";
import { getSession } from "@/lib/auth";
import { listDecisionsForOperator } from "@/lib/decisions";
import {
  getCalibrationSummaryForOperator,
  listDueReviewsForOperator,
  listRecentLessonsForOperator,
} from "@/lib/learning";
import { CalibrationCard, DueReviewsCard, PastLessonsCard } from "@/components/review-widgets";

export default async function DecisionsPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const [rows, dueReviews, calibration, pastLessons] = await Promise.all([
    listDecisionsForOperator(session.id),
    listDueReviewsForOperator(session.id, { includeUpcoming: true }),
    getCalibrationSummaryForOperator(session.id),
    listRecentLessonsForOperator(session.id, { limit: 5 }),
  ]);

  return (
    <main className="shell">
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "1rem",
          marginBottom: "1.75rem",
        }}
      >
        <div>
          <p className="muted" style={{ margin: 0, letterSpacing: "0.08em", fontSize: "0.75rem" }}>
            DECISION COUNCIL OS · M2
          </p>
          <h1 style={{ margin: "0.35rem 0 0.25rem", fontSize: "1.9rem" }}>Decisions</h1>
          <p className="muted" style={{ margin: 0 }}>
            Signed in as {session.displayName} ({session.email})
          </p>
        </div>
        <form action={signOutAction}>
          <button className="btn btn-ghost" type="submit">
            Sign out
          </button>
        </form>
      </header>

      <div style={{ display: "grid", gap: "1.25rem" }}>
        <DueReviewsCard items={dueReviews.slice(0, 10)} />
        <CalibrationCard summary={calibration} />
        <CreateDecisionForm />
        <PastLessonsCard lessons={pastLessons} title="Before you frame a new decision: past lessons" />
        <FakeJobButton />

        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>Your decisions</h2>
          {rows.length === 0 ? (
            <p className="muted" style={{ marginBottom: 0 }}>
              No decisions yet. Create one above.
            </p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "0.75rem" }}>
              {rows.map((d) => (
                <li key={d.id}>
                  <Link
                    href={`/decisions/${d.id}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: "1rem",
                      alignItems: "center",
                      padding: "0.85rem 0.9rem",
                      borderRadius: 10,
                      border: "1px solid var(--border)",
                      background: "var(--bg)",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{d.question}</div>
                      <div className="muted" style={{ fontSize: "0.85rem", marginTop: 4 }}>
                        {d.context ? d.context.slice(0, 120) : "No context"}
                        {d.context && d.context.length > 120 ? "…" : ""}
                      </div>
                    </div>
                    <span className="badge">{d.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

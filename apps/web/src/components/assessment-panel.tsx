"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  refreshAssessmentAction,
  startAssessmentAction,
} from "@/app/assessment-actions";
import { STUB_PROVIDER } from "@/domain/llm-port";
import type { AssessmentReportView } from "@/lib/assessment";
import { StubNotice } from "@/components/stub-notice";

type Props = {
  decisionId: string;
  canStart: boolean;
  blockedReason: string | null;
  initialReport: AssessmentReportView | null;
};

function statusColor(status: string) {
  if (status === "completed") return "var(--ok)";
  if (status === "failed") return "var(--danger)";
  if (status === "running" || status === "pending") return "var(--warn)";
  return "var(--muted)";
}

export function AssessmentPanel({
  decisionId,
  canStart,
  blockedReason,
  initialReport,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const report = initialReport;
  const running = report?.status === "running" || report?.status === "pending";

  useEffect(() => {
    if (!running || !report) return;
    const timer = setInterval(() => {
      startTransition(async () => {
        await refreshAssessmentAction(report.id);
        router.refresh();
      });
    }, 2000);
    return () => clearInterval(timer);
  }, [running, report, router]);

  function start() {
    setError(null);
    startTransition(async () => {
      const result = await startAssessmentAction(decisionId);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Assessment</h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              Scores and tradeoffs from the Council Specification and DeliberationReport. Decide
              support only — Assessment never creates a DecisionRecord.
            </p>
          </div>
          {report ? (
            <span
              className="badge"
              style={{
                color: statusColor(report.status),
                borderColor: `color-mix(in srgb, ${statusColor(report.status)} 35%, transparent)`,
                background: `color-mix(in srgb, ${statusColor(report.status)} 14%, transparent)`,
              }}
            >
              {report.status}
            </span>
          ) : null}
        </header>

        {!report ? (
          <p className="muted" style={{ margin: 0 }}>
            No AssessmentReport yet. Run assessment after deliberation finishes.
          </p>
        ) : null}

        {report?.readyToDecide ? (
          <div
            style={{
              margin: 0,
              padding: "0.75rem 0.9rem",
              borderRadius: 8,
              border: "1px solid color-mix(in srgb, var(--ok) 35%, transparent)",
              background: "color-mix(in srgb, var(--ok) 10%, transparent)",
              display: "grid",
              gap: "0.65rem",
            }}
          >
            <p style={{ margin: 0 }}>
              Ready to decide. Review the recommendation below, then create a DecisionRecord when
              you choose. You decide — nothing here auto-decides.
            </p>
            <div>
              <Link href={`/decisions/${decisionId}/record`} className="btn btn-primary">
                Create DecisionRecord
              </Link>
            </div>
          </div>
        ) : null}

        {report?.status === "failed" ? (
          <p className="error" style={{ margin: 0 }}>
            {report.recommendation || "Assessment failed."} You can re-run assessment; Record still
            requires a completed AssessmentReport.
          </p>
        ) : null}

        {error ? <p className="error">{error}</p> : null}

        <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", alignItems: "center" }}>
          {canStart ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={pending || running}
              onClick={start}
            >
              {pending && !running
                ? "Starting…"
                : running
                  ? "Assessment running…"
                  : report
                    ? "Run assessment again"
                    : "Run assessment"}
            </button>
          ) : blockedReason ? (
            <span className="muted" style={{ fontSize: "0.9rem" }}>
              {blockedReason}
            </span>
          ) : null}

          {running ? (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={pending}
              onClick={() => {
                startTransition(async () => {
                  await refreshAssessmentAction(report!.id);
                  router.refresh();
                });
              }}
            >
              Refresh
            </button>
          ) : null}
        </div>
      </section>

      {report && report.status !== "running" && report.status !== "pending" ? (
        <ReportDetails report={report} />
      ) : null}
    </div>
  );
}

function ReportDetails({ report }: { report: AssessmentReportView }) {
  const isStub = report.scores.generatedBy?.provider === STUB_PROVIDER;
  const weighted = report.scores.method === "weighted_average";
  return (
    <>
      {isStub ? <StubNotice what="This assessment" /> : null}
      {report.recommendation && report.status === "completed" ? (
        <section className="card" style={{ display: "grid", gap: "0.65rem" }}>
          <header style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem" }}>
            <h3 style={{ margin: 0, fontSize: "1rem" }}>Non-binding recommendation</h3>
            {report.confidence !== null ? (
              <span className="badge">confidence {report.confidence.toFixed(2)}</span>
            ) : null}
          </header>
          <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{report.recommendation}</p>
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            This is decide support. The Operator creates the DecisionRecord separately.
          </p>
        </section>
      ) : null}

      <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
        <h3 style={{ margin: 0, fontSize: "1rem" }}>Tradeoffs</h3>
        {report.tradeoffs.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No tradeoffs recorded.
          </p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "0.65rem" }}>
            {report.tradeoffs.map((t) => (
              <li key={`${t.title}-${t.description.slice(0, 24)}`}>
                <strong>{t.title}</strong>
                <div style={{ marginTop: "0.2rem" }}>{t.description}</div>
                {t.favors ? (
                  <div className="muted" style={{ marginTop: "0.2rem", fontSize: "0.85rem" }}>
                    Favors: {t.favors}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
        <h3 style={{ margin: 0, fontSize: "1rem" }}>Scores</h3>
        {report.scores.summary ? (
          <p className="muted" style={{ margin: 0 }}>
            {report.scores.summary}
          </p>
        ) : null}
        {weighted ? (
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            Overall = weighted average of criterion scores, using your weights from the
            specification (score × weight ÷ total weight).
            {report.scores.generatedBy && !isStub
              ? ` Criterion scores by ${report.scores.generatedBy.model}.`
              : ""}
          </p>
        ) : null}
        {report.scores.options.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No option scores recorded.
          </p>
        ) : (
          <div style={{ display: "grid", gap: "0.75rem" }}>
            {report.scores.options.map((o) => (
              <article
                key={o.optionId}
                style={{
                  display: "grid",
                  gap: "0.45rem",
                  padding: "0.75rem",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                }}
              >
                <header
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "0.75rem",
                    flexWrap: "wrap",
                  }}
                >
                  <strong>
                    {o.rank ? `#${o.rank} ` : ""}
                    {o.optionLabel}
                  </strong>
                  <span className="badge">overall {o.overall.toFixed(2)}</span>
                </header>
                {o.criteria.length ? (
                  <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                    {o.criteria.map((c) => (
                      <li key={`${o.optionId}-${c.criterion}`}>
                        {c.criterion}: {c.score.toFixed(2)}
                        {c.weight !== undefined ? (
                          <span className="muted" style={{ marginLeft: "0.35rem", fontSize: "0.85rem" }}>
                            × weight {c.weight}
                            {c.contribution !== undefined
                              ? ` → +${c.contribution.toFixed(2)}`
                              : ""}
                          </span>
                        ) : null}
                        {c.note ? (
                          <span className="muted" style={{ marginLeft: "0.35rem" }}>
                            — {c.note}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

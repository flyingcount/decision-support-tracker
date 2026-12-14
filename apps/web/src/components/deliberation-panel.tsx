"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  refreshDeliberationAction,
  startDeliberationAction,
} from "@/app/deliberation-actions";
import { STUB_PROVIDER, providerOf } from "@/domain/llm-port";
import type { DeliberationReportView } from "@/lib/deliberation";
import { StubBadge, StubNotice } from "@/components/stub-notice";

type Props = {
  decisionId: string;
  canStart: boolean;
  readinessMissing: string[];
  initialReport: DeliberationReportView | null;
};

function statusColor(status: string) {
  if (status === "completed") return "var(--ok)";
  if (status === "failed") return "var(--danger)";
  if (status === "running" || status === "pending") return "var(--warn)";
  return "var(--muted)";
}

export function DeliberationPanel({
  decisionId,
  canStart,
  readinessMissing,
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
        await refreshDeliberationAction(report.id);
        router.refresh();
      });
    }, 2000);
    return () => clearInterval(timer);
  }, [running, report, router]);

  function start() {
    setError(null);
    startTransition(async () => {
      const result = await startDeliberationAction(decisionId);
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
        <header style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Deliberation</h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              Freezes the Council Specification as an input snapshot, then runs each seat asynchronously.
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
            No DeliberationReport yet. Starting deliberation locks the specification snapshot for this run.
          </p>
        ) : null}

        {report?.status === "failed" ? (
          <p className="error" style={{ margin: 0 }}>
            {report.errorMessage || "Deliberation failed."} Assessment (M4) can still proceed later; Record
            requires an AssessmentReport.
          </p>
        ) : null}

        {error ? <p className="error">{error}</p> : null}

        <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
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
                  ? "Deliberation running…"
                  : report
                    ? "Run deliberation again"
                    : "Start deliberation"}
            </button>
          ) : readinessMissing.length ? (
            <span className="muted" style={{ fontSize: "0.9rem" }}>
              Cannot start — missing: {readinessMissing.join(", ")}.
            </span>
          ) : (
            <span className="muted" style={{ fontSize: "0.9rem" }}>
              Deliberation cannot be started from the current Decision status.
            </span>
          )}
          {running ? (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={pending}
              onClick={() => {
                startTransition(async () => {
                  await refreshDeliberationAction(report!.id);
                  router.refresh();
                });
              }}
            >
              Refresh
            </button>
          ) : null}
          {report && (report.status === "completed" || report.status === "failed") ? (
            <Link href={`/decisions/${decisionId}/assessment`} className="btn btn-ghost">
              Continue to Assessment
            </Link>
          ) : null}
        </div>
      </section>

      {report ? <ReportDetails report={report} /> : null}
    </div>
  );
}

function ReportDetails({ report }: { report: DeliberationReportView }) {
  const snapshot = report.inputSnapshot;
  const seatLabels = new Map(
    snapshot.specification.seatCharges.map((s) => [s.seatKey, s.label]),
  );
  const anyStub = report.perspectives.some((p) => providerOf(p.rawOutput) === STUB_PROVIDER);

  return (
    <>
      {anyStub ? <StubNotice what="These council perspectives" /> : null}
      <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
        <h3 style={{ margin: 0, fontSize: "1rem" }}>Input snapshot</h3>
        <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
          Frozen at {new Date(snapshot.snappedAt).toLocaleString()}
        </p>
        <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{snapshot.specification.problemFraming}</p>
        <div style={{ display: "grid", gap: "0.35rem" }}>
          <strong style={{ fontSize: "0.85rem" }}>Options under test</strong>
          <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
            {snapshot.specification.optionsUnderTest.map((o) => (
              <li key={o.id}>{o.label}</li>
            ))}
          </ul>
        </div>
      </section>

      {report.synthesis ? (
        <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>Synthesis</h3>
          <p style={{ margin: 0 }}>{report.synthesis.summary}</p>
          <div>
            <strong style={{ fontSize: "0.85rem" }}>Agreement</strong>
            <ul style={{ margin: "0.35rem 0 0", paddingLeft: "1.1rem" }}>
              {report.synthesis.pointsOfAgreement.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          <div>
            <strong style={{ fontSize: "0.85rem" }}>Tension / dissent</strong>
            <ul style={{ margin: "0.35rem 0 0", paddingLeft: "1.1rem" }}>
              {report.synthesis.pointsOfTension.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section style={{ display: "grid", gap: "0.85rem" }}>
        <h3 style={{ margin: 0, fontSize: "1.05rem" }}>Perspectives</h3>
        {report.perspectives.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Seat perspectives will appear as jobs complete.
          </p>
        ) : (
          report.perspectives.map((p) => (
            <article key={p.id} className="card" style={{ display: "grid", gap: "0.65rem" }}>
              <header style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem" }}>
                <h4 style={{ margin: 0, fontSize: "1rem" }}>
                  {seatLabels.get(p.seatKey) ?? p.seatKey}
                  <span className="muted" style={{ fontWeight: 500, marginLeft: "0.5rem" }}>
                    ({p.seatKey})
                  </span>
                </h4>
                <span style={{ display: "flex", gap: "0.4rem" }}>
                  {providerOf(p.rawOutput) === STUB_PROVIDER ? <StubBadge /> : null}
                  {p.confidence !== null ? (
                    <span className="badge">confidence {p.confidence.toFixed(2)}</span>
                  ) : null}
                </span>
              </header>
              <div>
                <strong style={{ fontSize: "0.8rem" }}>Stance</strong>
                <p style={{ margin: "0.25rem 0 0" }}>{p.stance || "—"}</p>
              </div>
              <div>
                <strong style={{ fontSize: "0.8rem" }}>Risks</strong>
                {p.risks.length ? (
                  <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.1rem" }}>
                    {p.risks.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted" style={{ margin: "0.25rem 0 0" }}>
                    None listed
                  </p>
                )}
              </div>
              <div>
                <strong style={{ fontSize: "0.8rem" }}>Recommendation</strong>
                <p style={{ margin: "0.25rem 0 0" }}>{p.recommendation || "—"}</p>
              </div>
              <div>
                <strong style={{ fontSize: "0.8rem" }}>Dissent</strong>
                <p style={{ margin: "0.25rem 0 0" }}>{p.dissent || "None recorded"}</p>
              </div>
            </article>
          ))
        )}
      </section>
    </>
  );
}

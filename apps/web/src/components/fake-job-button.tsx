"use client";

import { useState, useTransition } from "react";
import { runFakeJobAction } from "@/app/actions";

export function FakeJobButton() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="card" style={{ display: "grid", gap: "0.75rem" }}>
      <div>
        <h2 style={{ margin: "0 0 0.35rem", fontSize: "1.05rem" }}>Outbox / LLM Port check</h2>
        <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
          Enqueues a fake completion job and processes it in-process via the LLM Port stub.
        </p>
      </div>
      <button
        className="btn btn-ghost"
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const res = await runFakeJobAction();
            if (res.error) {
              setError(res.error);
              setResult(null);
              return;
            }
            setResult(`Job ${res.jobId} → ${res.jobStatus}`);
          });
        }}
      >
        {pending ? "Running…" : "Run fake completion job"}
      </button>
      {result ? <p style={{ margin: 0, color: "var(--ok)" }}>{result}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}

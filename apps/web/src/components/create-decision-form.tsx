"use client";

import { useActionState } from "react";
import { createDecisionAction, type ActionState } from "@/app/actions";

export function CreateDecisionForm() {
  const [state, formAction, pending] = useActionState(createDecisionAction, {} as ActionState);

  return (
    <form action={formAction} className="card" style={{ display: "grid", gap: "1rem" }}>
      <h2 style={{ margin: 0, fontSize: "1.1rem" }}>New decision</h2>
      <div className="field">
        <label htmlFor="question">Question</label>
        <input id="question" name="question" required placeholder="What should we decide?" />
      </div>
      <div className="field">
        <label htmlFor="context">Context</label>
        <textarea
          id="context"
          name="context"
          rows={4}
          placeholder="Background, constraints, stakeholders…"
        />
      </div>
      {state.error ? <p className="error">{state.error}</p> : null}
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Create decision"}
      </button>
    </form>
  );
}

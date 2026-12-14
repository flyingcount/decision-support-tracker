"use client";

import { useActionState } from "react";
import type { ActionState } from "@/app/actions";

type AuthFormProps = {
  mode: "sign-in" | "sign-up";
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
};

export function AuthForm({ mode, action }: AuthFormProps) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="card" style={{ display: "grid", gap: "1rem" }}>
      {mode === "sign-up" ? (
        <div className="field">
          <label htmlFor="displayName">Display name</label>
          <input id="displayName" name="displayName" required autoComplete="name" />
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
        />
      </div>
      {state.error ? <p className="error">{state.error}</p> : null}
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Working…" : mode === "sign-up" ? "Create operator" : "Sign in"}
      </button>
    </form>
  );
}

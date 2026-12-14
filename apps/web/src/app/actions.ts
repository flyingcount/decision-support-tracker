"use server";

import { redirect } from "next/navigation";
import {
  authenticateOperator,
  clearSessionCookie,
  registerOperator,
  requireSession,
  setSessionCookie,
} from "@/lib/auth";
import { createDecision } from "@/lib/decisions";
import { enqueueJob, processOutbox } from "@/infrastructure/jobs/outbox";

export type ActionState = {
  error?: string;
  ok?: boolean;
  jobId?: string;
  jobStatus?: string;
};

export async function signUpAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") ?? "");
  const displayName = String(formData.get("displayName") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!email || !displayName || password.length < 8) {
    return { error: "Email, display name, and password (8+ chars) are required." };
  }

  try {
    const operator = await registerOperator({ email, displayName, password });
    await setSessionCookie(operator);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sign-up failed";
    if (message.includes("unique") || message.includes("duplicate")) {
      return { error: "An operator with that email already exists." };
    }
    return { error: message };
  }

  redirect("/decisions");
}

export async function signInAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const operator = await authenticateOperator(email, password);
  if (!operator) {
    return { error: "Invalid email or password." };
  }
  await setSessionCookie(operator);
  redirect("/decisions");
}

export async function signOutAction() {
  await clearSessionCookie();
  redirect("/sign-in");
}

export async function createDecisionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let operator;
  try {
    operator = await requireSession();
  } catch {
    return { error: "Sign in required." };
  }

  const question = String(formData.get("question") ?? "").trim();
  const context = String(formData.get("context") ?? "").trim();
  if (!question) {
    return { error: "Question is required." };
  }

  const decision = await createDecision({
    operatorId: operator.id,
    question,
    context,
  });
  redirect(`/decisions/${decision.id}`);
}

export async function runFakeJobAction(): Promise<ActionState> {
  try {
    await requireSession();
  } catch {
    return { error: "Sign in required." };
  }

  const job = await enqueueJob("fake_completion", {
    prompt: "M1 fake completion end-to-end",
  });
  const processed = await processOutbox(5);
  const mine = processed.find((p) => p.id === job.id);
  return {
    ok: true,
    jobId: job.id,
    jobStatus: mine?.status ?? "unknown",
  };
}

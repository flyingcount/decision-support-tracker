import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  getLatestAssessmentForDecision,
  startAssessment,
} from "@/lib/assessment";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in required" } },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const report = await getLatestAssessmentForDecision(id, session.id);
  if (report === null) {
    const { getDecisionForOperator } = await import("@/lib/decisions");
    const decision = await getDecisionForOperator(id, session.id);
    if (!decision) {
      return NextResponse.json(
        { error: { code: "not_found", message: "Decision not found" } },
        { status: 404 },
      );
    }
    return NextResponse.json({ decisionId: id, report: null });
  }

  return NextResponse.json({ decisionId: id, report });
}

export async function POST(request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in required" } },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const processNow = url.searchParams.get("process") !== "0";

  try {
    const result = await startAssessment({
      decisionId: id,
      operatorId: session.id,
      processNow,
    });

    return NextResponse.json(
      {
        accepted: true,
        decisionStatus: result.decisionStatus,
        report: result.report,
      },
      { status: 202 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start assessment";
    const status = message.includes("not found")
      ? 404
      : message.includes("already running")
        ? 409
        : message.includes("Cannot start") ||
            message.includes("required") ||
            message.includes("Wait for")
          ? 400
          : 400;
    return NextResponse.json(
      {
        error: {
          code:
            status === 404
              ? "not_found"
              : status === 409
                ? "conflict"
                : "invalid_argument",
          message,
        },
      },
      { status },
    );
  }
}

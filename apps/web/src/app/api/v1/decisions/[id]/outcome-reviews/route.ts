import { NextResponse } from "next/server";
import type { AssumptionLearningPatch } from "@/domain/learning";
import { getSession } from "@/lib/auth";
import {
  completeOutcomeReview,
  getOutcomeReviewForOperator,
} from "@/lib/learning";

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
  const review = await getOutcomeReviewForOperator(id, session.id);
  if (review === null) {
    const { getDecisionForOperator } = await import("@/lib/decisions");
    const decision = await getDecisionForOperator(id, session.id);
    if (!decision) {
      return NextResponse.json(
        { error: { code: "not_found", message: "Decision not found" } },
        { status: 404 },
      );
    }
    return NextResponse.json({ decisionId: id, review: null });
  }

  return NextResponse.json({ decisionId: id, review });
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
  const body = (await request.json().catch(() => null)) as {
    verdict?: unknown;
    notes?: unknown;
    resultVsExpectation?: unknown;
    lesson?: unknown;
    assumptionUpdates?: AssumptionLearningPatch[];
  } | null;

  if (!body) {
    return NextResponse.json(
      { error: { code: "invalid_argument", message: "JSON body required" } },
      { status: 400 },
    );
  }

  try {
    const result = await completeOutcomeReview({
      decisionId: id,
      operatorId: session.id,
      body,
    });

    return NextResponse.json(
      {
        decisionStatus: result.decisionStatus,
        review: result.review,
        lesson: result.lesson,
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not complete OutcomeReview";
    const status = message.includes("not found")
      ? 404
      : message.includes("already exists")
        ? 409
        : message.includes("Cannot complete") ||
            message.includes("required") ||
            message.includes("locked")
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

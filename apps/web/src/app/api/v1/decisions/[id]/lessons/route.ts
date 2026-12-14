import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createLesson, listLessonsForOperator } from "@/lib/learning";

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
  const lessons = await listLessonsForOperator(id, session.id);
  if (lessons === null) {
    return NextResponse.json(
      { error: { code: "not_found", message: "Decision not found" } },
      { status: 404 },
    );
  }

  return NextResponse.json({ decisionId: id, lessons });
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
    body?: unknown;
    outcomeReviewId?: string;
  } | null;

  if (!body || body.body === undefined) {
    return NextResponse.json(
      { error: { code: "invalid_argument", message: "JSON body with body text required" } },
      { status: 400 },
    );
  }

  try {
    const lesson = await createLesson({
      decisionId: id,
      operatorId: session.id,
      body: body.body,
      outcomeReviewId: body.outcomeReviewId,
    });
    return NextResponse.json({ lesson }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create lesson";
    const status = message.includes("not found")
      ? 404
      : message.includes("only be captured") || message.includes("required")
        ? 400
        : 400;
    return NextResponse.json(
      {
        error: {
          code: status === 404 ? "not_found" : "invalid_argument",
          message,
        },
      },
      { status },
    );
  }
}

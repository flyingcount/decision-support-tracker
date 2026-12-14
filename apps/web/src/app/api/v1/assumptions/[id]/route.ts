import { NextResponse } from "next/server";
import type { AssumptionConfidence, AssumptionStatus } from "@/domain/architect";
import { updateAssumption } from "@/lib/architect";
import { getSession } from "@/lib/auth";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in required" } },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    statement?: string;
    confidence?: AssumptionConfidence;
    status?: AssumptionStatus;
  } | null;

  if (!body) {
    return NextResponse.json(
      { error: { code: "invalid_argument", message: "JSON body required" } },
      { status: 400 },
    );
  }

  try {
    const assumption = await updateAssumption({
      assumptionId: id,
      operatorId: session.id,
      statement: body.statement,
      confidence: body.confidence,
      status: body.status,
    });
    return NextResponse.json({ assumption });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Update failed";
    const status = message.includes("not found")
      ? 404
      : message.includes("locked")
        ? 409
        : 400;
    return NextResponse.json(
      {
        error: {
          code:
            status === 404 ? "not_found" : status === 409 ? "conflict" : "invalid_argument",
          message,
        },
      },
      { status },
    );
  }
}

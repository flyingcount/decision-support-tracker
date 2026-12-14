import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  getDecisionRecordByIdForOperator,
  refuseDecisionRecordUpdate,
} from "@/lib/record";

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
  const record = await getDecisionRecordByIdForOperator(id, session.id);
  if (!record) {
    return NextResponse.json(
      { error: { code: "not_found", message: "DecisionRecord not found" } },
      { status: 404 },
    );
  }

  return NextResponse.json({ record });
}

/** Binding fields are immutable — refuse in-place updates (S5.1). */
export async function PATCH() {
  try {
    refuseDecisionRecordUpdate();
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "DecisionRecord is immutable; rationale and chosen options cannot be updated";
    return NextResponse.json(
      { error: { code: "failed_precondition", message } },
      { status: 409 },
    );
  }
}

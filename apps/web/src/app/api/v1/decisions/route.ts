import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createDecision, listDecisionsForOperator } from "@/lib/decisions";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in required" } },
      { status: 401 },
    );
  }
  const items = await listDecisionsForOperator(session.id);
  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in required" } },
      { status: 401 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    question?: string;
    context?: string;
  } | null;

  if (!body?.question?.trim()) {
    return NextResponse.json(
      { error: { code: "invalid_argument", message: "question is required" } },
      { status: 400 },
    );
  }

  const decision = await createDecision({
    operatorId: session.id,
    question: body.question,
    context: body.context ?? "",
  });

  return NextResponse.json({ decision }, { status: 201 });
}

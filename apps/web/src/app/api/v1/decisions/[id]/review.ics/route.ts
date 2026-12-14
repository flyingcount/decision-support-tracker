import { NextResponse } from "next/server";
import { buildReviewIcs } from "@/domain/review-schedule";
import { getSession } from "@/lib/auth";
import { getDecisionForOperator } from "@/lib/decisions";
import { getDecisionRecordForOperator } from "@/lib/record";

type RouteContext = { params: Promise<{ id: string }> };

/** Download an all-day calendar reminder for a decision's review date. */
export async function GET(request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in required" } },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const decision = await getDecisionForOperator(id, session.id);
  const record = decision ? await getDecisionRecordForOperator(id, session.id) : null;
  if (!decision || !record?.reviewDueAt) {
    return NextResponse.json(
      { error: { code: "not_found", message: "No review date for this decision" } },
      { status: 404 },
    );
  }

  const url = new URL(`/decisions/${id}/review`, request.url).toString();
  const body = buildReviewIcs({
    uid: `review-${id}@decision-council-os`,
    title: `Review decision: ${decision.question}`,
    description: [
      record.expectedOutcome ? `Expected: ${record.expectedOutcome}` : null,
      record.confidencePct !== null ? `Confidence: ${record.confidencePct}%` : null,
      `Review: ${url}`,
    ]
      .filter(Boolean)
      .join("\n"),
    dueDate: record.reviewDueAt,
    url,
  });

  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="decision-review-${id}.ics"`,
    },
  });
}

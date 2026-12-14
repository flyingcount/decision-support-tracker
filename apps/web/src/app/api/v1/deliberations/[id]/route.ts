import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getDeliberationReportForOperator } from "@/lib/deliberation";
import { processOutbox } from "@/infrastructure/jobs/outbox";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in required" } },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  if (url.searchParams.get("process") === "1") {
    await processOutbox(10);
  }

  const report = await getDeliberationReportForOperator(id, session.id);
  if (!report) {
    return NextResponse.json(
      { error: { code: "not_found", message: "Deliberation report not found" } },
      { status: 404 },
    );
  }

  return NextResponse.json({ report });
}

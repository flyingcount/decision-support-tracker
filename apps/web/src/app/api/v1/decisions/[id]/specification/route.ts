import { NextResponse } from "next/server";
import { assessSpecReadiness, type CouncilSpecDraft } from "@/domain/architect";
import { getSpecificationForOperator, updateSpecification } from "@/lib/architect";
import { getSession } from "@/lib/auth";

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
  const bundle = await getSpecificationForOperator(id, session.id);
  if (!bundle) {
    return NextResponse.json(
      { error: { code: "not_found", message: "Decision not found" } },
      { status: 404 },
    );
  }

  return NextResponse.json({
    decisionId: id,
    status: bundle.decision.status,
    specification: bundle.specification
      ? {
          id: bundle.specification.id,
          ...bundle.draft,
          createdAt: bundle.specification.createdAt,
          updatedAt: bundle.specification.updatedAt,
        }
      : null,
    readiness: bundle.readiness,
    editable: bundle.editable,
  });
}

export async function PUT(request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in required" } },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as Partial<CouncilSpecDraft> | null;
  if (!body) {
    return NextResponse.json(
      { error: { code: "invalid_argument", message: "JSON body required" } },
      { status: 400 },
    );
  }

  const draft: CouncilSpecDraft = {
    problemFraming: String(body.problemFraming ?? ""),
    optionsUnderTest: Array.isArray(body.optionsUnderTest) ? body.optionsUnderTest : [],
    constraints: Array.isArray(body.constraints) ? body.constraints.map(String) : [],
    successCriteria: Array.isArray(body.successCriteria)
      ? body.successCriteria.map(String)
      : [],
    criterionWeights:
      body.criterionWeights && typeof body.criterionWeights === "object"
        ? (body.criterionWeights as Record<string, number>)
        : {},
    seatCharges: Array.isArray(body.seatCharges) ? body.seatCharges : [],
  };

  try {
    const result = await updateSpecification({
      decisionId: id,
      operatorId: session.id,
      draft,
    });
    const readiness = assessSpecReadiness(result.draft);
    return NextResponse.json({
      specification: {
        id: result.specification.id,
        ...result.draft,
      },
      status: result.status,
      readiness,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Update failed";
    const status = message.includes("not found")
      ? 404
      : message.includes("locked")
        ? 409
        : 400;
    return NextResponse.json(
      { error: { code: status === 404 ? "not_found" : status === 409 ? "conflict" : "invalid_argument", message } },
      { status },
    );
  }
}

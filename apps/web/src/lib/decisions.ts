import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { decisions } from "@/db/schema";

export async function listDecisionsForOperator(operatorId: string) {
  const db = getDb();
  return db
    .select({
      id: decisions.id,
      question: decisions.question,
      context: decisions.context,
      status: decisions.status,
      createdAt: decisions.createdAt,
      updatedAt: decisions.updatedAt,
    })
    .from(decisions)
    .where(eq(decisions.operatorId, operatorId))
    .orderBy(desc(decisions.createdAt));
}

export async function createDecision(input: {
  operatorId: string;
  question: string;
  context: string;
}) {
  const db = getDb();
  const [row] = await db
    .insert(decisions)
    .values({
      operatorId: input.operatorId,
      question: input.question.trim(),
      context: input.context.trim(),
      status: "draft",
    })
    .returning();
  return row;
}

export async function getDecisionForOperator(decisionId: string, operatorId: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(decisions)
    .where(and(eq(decisions.id, decisionId), eq(decisions.operatorId, operatorId)))
    .limit(1);
  return row ?? null;
}

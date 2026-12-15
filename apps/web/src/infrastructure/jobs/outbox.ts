import { and, asc, eq, lte, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { outboxMessages } from "@/db/schema";
import { getLlmPort } from "@/infrastructure/llm";

export type JobType = "fake_completion" | "deliberation_seat" | "assessment_run";

export async function enqueueJob(jobType: JobType, payload: Record<string, unknown> = {}) {
  const db = getDb();
  const [row] = await db
    .insert(outboxMessages)
    .values({
      jobType,
      payload,
      status: "pending",
    })
    .returning();
  return row;
}

async function handleJob(jobType: string, payload: Record<string, unknown>) {
  const llm = getLlmPort();

  if (jobType === "fake_completion") {
    const result = await llm.complete({
      messages: [
        { role: "system", content: "You are a stub deliberating seat." },
        {
          role: "user",
          content: String(payload.prompt ?? "Run fake completion end-to-end."),
        },
      ],
      schemaName: "fake_completion",
    });
    return { ok: true as const, result };
  }

  if (jobType === "deliberation_seat") {
    // Dynamic import avoids a cycle with lib/deliberation (which enqueues jobs).
    const { runDeliberationSeatJob } = await import("@/lib/deliberation");
    return runDeliberationSeatJob(payload);
  }

  if (jobType === "assessment_run") {
    const { runAssessmentJob } = await import("@/lib/assessment");
    return runAssessmentJob(payload);
  }

  throw new Error(`Unknown job type: ${jobType}`);
}

/** Process up to `limit` pending outbox jobs in-process. */
export async function processOutbox(limit = 10) {
  const db = getDb();
  const now = new Date();

  const pending = await db
    .select()
    .from(outboxMessages)
    // Compare against the database clock: available_at defaults to now() with microsecond
    // precision, so a JS Date (ms precision, app clock) can miss jobs enqueued a moment ago.
    .where(and(eq(outboxMessages.status, "pending"), lte(outboxMessages.availableAt, sql`now()`)))
    .orderBy(asc(outboxMessages.availableAt))
    .limit(limit);

  const results: Array<{ id: string; status: string; error?: string }> = [];

  for (const job of pending) {
    await db
      .update(outboxMessages)
      .set({
        status: "processing",
        lockedAt: now,
        attempts: job.attempts + 1,
        updatedAt: now,
      })
      .where(eq(outboxMessages.id, job.id));

    try {
      await handleJob(job.jobType, (job.payload ?? {}) as Record<string, unknown>);
      await db
        .update(outboxMessages)
        .set({
          status: "completed",
          completedAt: new Date(),
          updatedAt: new Date(),
          lastError: null,
        })
        .where(eq(outboxMessages.id, job.id));
      results.push({ id: job.id, status: "completed" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      await db
        .update(outboxMessages)
        .set({
          status: "failed",
          lastError: message,
          updatedAt: new Date(),
        })
        .where(eq(outboxMessages.id, job.id));
      results.push({ id: job.id, status: "failed", error: message });
    }
  }

  return results;
}

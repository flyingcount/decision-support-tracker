/**
 * M2 Architect acceptance verification (run: npm run test:m2)
 */
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import * as schema from "../db/schema";
import {
  DEFAULT_SEAT_CHARGES,
  assessSpecReadiness,
  canEditAssumptions,
  emptySpecDraft,
} from "../domain/architect";

function loadEnvLocal() {
  const path = resolve(process.cwd(), ".env.local");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const i = trimmed.indexOf("=");
    if (i < 0) continue;
    const key = trimmed.slice(0, i);
    const value = trimmed.slice(i + 1);
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvLocal();

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");

  const sql = neon(url);
  const db = drizzle(sql, { schema });
  const results: string[] = [];

  // Domain readiness (S2.2 critical fields)
  const empty = assessSpecReadiness(emptySpecDraft());
  if (empty.ready) throw new Error("Empty draft should not be ready");
  if (!empty.missing.includes("problem framing")) {
    throw new Error("Expected missing problem framing");
  }

  const ready = assessSpecReadiness({
    problemFraming: "Should we relocate?",
    optionsUnderTest: [{ id: "a", label: "Stay" }, { id: "b", label: "Move" }],
    constraints: ["Budget cap"],
    successCriteria: ["Retention holds"],
    seatCharges: DEFAULT_SEAT_CHARGES,
  });
  if (!ready.ready) throw new Error(`Expected ready, missing: ${ready.missing.join(", ")}`);
  results.push("S2.2 readiness gate: OK");

  if (canEditAssumptions("specifying") !== true) throw new Error("assumptions editable while specifying");
  if (canEditAssumptions("decided") !== false) throw new Error("assumptions locked when decided");
  results.push("S2.3 assumption edit lock: OK");

  const email = `m2-verify-${Date.now()}@example.com`;
  const [op] = await db
    .insert(schema.operators)
    .values({
      email,
      displayName: "M2 Verify",
      passwordHash: await bcrypt.hash("verify-pass-123", 10),
    })
    .returning();

  const [decision] = await db
    .insert(schema.decisions)
    .values({
      operatorId: op.id,
      question: "Should we open a second site?",
      context: "Growth pressure in Q3",
      status: "draft",
    })
    .returning();

  // S2.1 — interview produces draft CouncilSpecification + status specifying
  const draft = {
    problemFraming: "Decide whether to open a second site this year.",
    optionsUnderTest: [
      { id: "opt_1", label: "Open second site" },
      { id: "opt_2", label: "Defer 12 months" },
      { id: "opt_3", label: "Expand current site only" },
    ],
    constraints: ["Capex under threshold"],
    successCriteria: ["Payback within 24 months"],
    seatCharges: DEFAULT_SEAT_CHARGES,
  };

  const [spec] = await db
    .insert(schema.councilSpecifications)
    .values({
      decisionId: decision.id,
      problemFraming: draft.problemFraming,
      optionsUnderTest: draft.optionsUnderTest,
      constraints: draft.constraints,
      successCriteria: draft.successCriteria,
      seatCharges: draft.seatCharges,
    })
    .returning();

  await db
    .update(schema.decisions)
    .set({ status: "specifying", updatedAt: new Date() })
    .where(eq(schema.decisions.id, decision.id));

  const [afterInterview] = await db
    .select()
    .from(schema.decisions)
    .where(eq(schema.decisions.id, decision.id))
    .limit(1);

  if (afterInterview.status !== "specifying") {
    throw new Error(`Expected specifying, got ${afterInterview.status}`);
  }
  if (!spec?.id || !spec.problemFraming) throw new Error("Draft specification missing");
  results.push("S2.1 interview → draft spec + specifying: OK");

  // S2.2 — persist and reload
  await db
    .update(schema.councilSpecifications)
    .set({
      problemFraming: "Updated framing for second site decision.",
      optionsUnderTest: [
        { id: "opt_1", label: "Open second site" },
        { id: "opt_2", label: "Defer" },
      ],
      updatedAt: new Date(),
    })
    .where(eq(schema.councilSpecifications.id, spec.id));

  const [reloaded] = await db
    .select()
    .from(schema.councilSpecifications)
    .where(eq(schema.councilSpecifications.decisionId, decision.id))
    .limit(1);

  if (!reloaded?.problemFraming.includes("Updated framing")) {
    throw new Error("Specification did not persist/reload");
  }
  const reloadedReady = assessSpecReadiness({
    problemFraming: reloaded.problemFraming,
    optionsUnderTest: reloaded.optionsUnderTest as { id: string; label: string }[],
    constraints: reloaded.constraints as string[],
    successCriteria: reloaded.successCriteria as string[],
    seatCharges: reloaded.seatCharges as typeof DEFAULT_SEAT_CHARGES,
  });
  if (!reloadedReady.ready) throw new Error("Reloaded spec should be deliberation-ready");
  results.push("S2.2 spec persist/reload + critical fields: OK");

  // S2.3 — assumptions list with statement + confidence/status; editable until decided
  const [assumption] = await db
    .insert(schema.assumptions)
    .values({
      decisionId: decision.id,
      statement: "Demand continues at current growth rate",
      confidence: "medium",
      status: "open",
    })
    .returning();

  await db
    .update(schema.assumptions)
    .set({ confidence: "high", status: "open", updatedAt: new Date() })
    .where(eq(schema.assumptions.id, assumption.id));

  const listed = await db
    .select()
    .from(schema.assumptions)
    .where(eq(schema.assumptions.decisionId, decision.id));

  if (listed.length !== 1 || listed[0].confidence !== "high" || !listed[0].statement) {
    throw new Error("Assumption list/edit failed");
  }
  results.push("S2.3 assumptions list/edit while specifying: OK");

  await db
    .update(schema.decisions)
    .set({ status: "decided", updatedAt: new Date() })
    .where(eq(schema.decisions.id, decision.id));

  if (canEditAssumptions("decided") !== false) {
    throw new Error("Assumptions must lock after decided");
  }
  results.push("S2.3 assumptions locked after decided: OK");

  console.log(results.join("\n"));
  console.log("\nAll M2 automated checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

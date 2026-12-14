/**
 * Minimal SQL migration runner. Applies src/db/migrations/*.sql in filename order,
 * each in its own transaction, and records applied files in schema_migrations.
 * Uses a session client that supports multi-statement files: Neon's WebSocket client for Neon
 * hosts (works where only HTTPS egress is allowed) and node-postgres for anything else.
 */
import { readdirSync, readFileSync } from "fs";
import { join, resolve } from "path";
import { Client as NeonClient } from "@neondatabase/serverless";
import { Client as PgClient } from "pg";
import { resolveDbDriver } from "./client";

type QueryClient = {
  connect(): Promise<unknown>;
  end(): Promise<unknown>;
  query<R extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: R[] }>;
};

function createClient(connectionString: string): QueryClient {
  const client =
    resolveDbDriver(connectionString) === "neon-http"
      ? new NeonClient({ connectionString })
      : new PgClient({ connectionString });
  return client as unknown as QueryClient;
}

// Scripts and tests run from apps/web.
export const MIGRATIONS_DIR = resolve(process.cwd(), "src/db/migrations");

export function listMigrationFiles(dir = MIGRATIONS_DIR): string[] {
  return readdirSync(dir)
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .sort();
}

async function withClient<T>(
  connectionString: string,
  fn: (client: QueryClient) => Promise<T>,
) {
  const client = createClient(connectionString);
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function ensureTable(client: QueryClient) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

async function appliedNames(client: QueryClient): Promise<Set<string>> {
  const exists = await client.query<{ exists: boolean }>(
    "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists",
  );
  if (!exists.rows[0]?.exists) return new Set();
  const { rows } = await client.query<{ name: string }>("SELECT name FROM schema_migrations");
  return new Set(rows.map((r) => r.name));
}

export async function runMigrations(input: {
  connectionString: string;
  dir?: string;
  dryRun?: boolean;
  log?: (line: string) => void;
}): Promise<{ applied: string[]; pending: string[] }> {
  const dir = input.dir ?? MIGRATIONS_DIR;
  const log = input.log ?? (() => {});
  return withClient(input.connectionString, async (client) => {
    const done = await appliedNames(client);
    const pending = listMigrationFiles(dir).filter((f) => !done.has(f));
    if (input.dryRun) return { applied: [], pending };

    await ensureTable(client);
    const applied: string[] = [];
    for (const file of pending) {
      const sql = readFileSync(join(dir, file), "utf8");
      log(`Applying ${file}`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(
          `Migration ${file} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      applied.push(file);
    }
    return { applied, pending: [] };
  });
}

export type VerifyResult = {
  ok: boolean;
  pending: string[];
  missingTables: string[];
  missingColumns: string[];
  immutabilityTrigger: boolean;
};

const REQUIRED_TABLES = [
  "operators",
  "decisions",
  "council_specifications",
  "assumptions",
  "deliberation_reports",
  "perspectives",
  "assessment_reports",
  "decision_records",
  "outcome_reviews",
  "lessons",
  "outbox_messages",
];

const REQUIRED_COLUMNS: Array<[string, string]> = [
  ["council_specifications", "criterion_weights"],
  ["decision_records", "expected_outcome"],
  ["decision_records", "confidence_pct"],
  ["decision_records", "pre_mortem"],
  ["decision_records", "key_assumptions"],
  ["decision_records", "review_due_at"],
  ["outcome_reviews", "result_vs_expectation"],
];

/** Read-only check that the database matches the migrations in this repo. */
export async function verifySchema(input: {
  connectionString: string;
  dir?: string;
}): Promise<VerifyResult> {
  return withClient(input.connectionString, async (client) => {
    const done = await appliedNames(client);
    const pending = listMigrationFiles(input.dir ?? MIGRATIONS_DIR).filter((f) => !done.has(f));

    const tables = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const tableSet = new Set(tables.rows.map((r) => r.table_name));
    const missingTables = REQUIRED_TABLES.filter((t) => !tableSet.has(t));

    const cols = await client.query<{ table_name: string; column_name: string }>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'",
    );
    const colSet = new Set(cols.rows.map((r) => `${r.table_name}.${r.column_name}`));
    const missingColumns = REQUIRED_COLUMNS.map(([t, c]) => `${t}.${c}`).filter(
      (key) => !colSet.has(key),
    );

    const trigger = await client.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM pg_trigger WHERE tgname = 'decision_records_immutable_binding' AND NOT tgisinternal",
    );
    const immutabilityTrigger = trigger.rows[0]?.n !== "0";

    return {
      ok: pending.length === 0 && !missingTables.length && !missingColumns.length && immutabilityTrigger,
      pending,
      missingTables,
      missingColumns,
      immutabilityTrigger,
    };
  });
}

import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeonHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

function requireDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return url;
}

export type DbDriver = "neon-http" | "pg";

/**
 * Pick the driver: Neon's HTTP driver for Neon URLs (serverless-friendly, used in production),
 * node-postgres for anything else (e.g. a local or CI Postgres container).
 * Override with DATABASE_DRIVER=neon-http|pg.
 */
export function resolveDbDriver(url: string, override = process.env.DATABASE_DRIVER): DbDriver {
  if (override === "pg" || override === "neon-http") return override;
  try {
    const host = new URL(url).hostname;
    return host.endsWith(".neon.tech") || host.endsWith(".neon.build") ? "neon-http" : "pg";
  } catch {
    return "pg";
  }
}

function createNeonDb(url: string) {
  return drizzleNeonHttp(neon(url), { schema });
}

export type Db = ReturnType<typeof createNeonDb>;

let pgPool: { url: string; pool: Pool } | null = null;

function getPool(url: string): Pool {
  if (pgPool && pgPool.url === url) return pgPool.pool;
  if (pgPool) void pgPool.pool.end();
  pgPool = { url, pool: new Pool({ connectionString: url, max: 5 }) };
  return pgPool.pool;
}

export function getDb(): Db {
  const url = requireDatabaseUrl();
  if (resolveDbDriver(url) === "neon-http") return createNeonDb(url);
  // Same query-builder API; the app does not use driver-specific features (no transactions).
  return drizzleNodePg(getPool(url), { schema }) as unknown as Db;
}

/** Close the pooled node-postgres connection (tests / scripts). */
export async function closeDb(): Promise<void> {
  if (pgPool) {
    const { pool } = pgPool;
    pgPool = null;
    await pool.end();
  }
}

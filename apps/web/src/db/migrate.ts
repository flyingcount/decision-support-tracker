/**
 * Apply pending SQL migrations to DATABASE_URL.
 *   npm run db:migrate            # apply
 *   npm run db:migrate -- --dry-run   # list pending, change nothing
 */
import { loadEnvLocal } from "./load-env";
import { runMigrations } from "./migrator";

async function main() {
  loadEnvLocal();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const dryRun = process.argv.includes("--dry-run");

  const result = await runMigrations({ connectionString: url, dryRun, log: console.log });
  if (dryRun) {
    console.log(
      result.pending.length
        ? `Pending migrations:\n${result.pending.map((f) => `  ${f}`).join("\n")}`
        : "No pending migrations.",
    );
    return;
  }
  console.log(
    result.applied.length ? `Applied ${result.applied.length} migration(s).` : "Already up to date.",
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

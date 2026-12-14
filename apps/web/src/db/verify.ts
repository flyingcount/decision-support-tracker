/** Read-only: check DATABASE_URL has every migration, table, column and the immutability trigger. */
import { loadEnvLocal } from "./load-env";
import { verifySchema } from "./migrator";

async function main() {
  loadEnvLocal();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const result = await verifySchema({ connectionString: url });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

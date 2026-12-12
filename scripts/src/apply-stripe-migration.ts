import { readFile } from "node:fs/promises";
import { Pool } from "pg";

const migrationUrl = new URL(
  "../../supabase/migrations/20261212_stripe_checkout.sql",
  import.meta.url,
);

async function main(): Promise<void> {
  const databaseUrl = process.env.SUPABASE_POSTGRES_URL?.trim();
  if (!databaseUrl) {
    throw new Error("SUPABASE_POSTGRES_URL must be configured.");
  }

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const migrationSql = await readFile(migrationUrl, "utf8");
    await pool.query("BEGIN");
    try {
      await pool.query(migrationSql);
      await pool.query("COMMIT");
    } catch (error) {
      await pool.query("ROLLBACK");
      throw error;
    }
    console.log("Stripe checkout database migration applied.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    "Stripe checkout database migration failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});

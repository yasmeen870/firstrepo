import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

const databaseUrl = process.env.SUPABASE_POSTGRES_URL;

if (!databaseUrl) {
  throw new Error(
    "SUPABASE_POSTGRES_URL must be set to connect the Gharas API to Supabase.",
  );
}

export const pool = new Pool({ connectionString: databaseUrl });
export const db = drizzle(pool, { schema });

export * from "./schema";

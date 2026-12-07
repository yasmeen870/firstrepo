import { defineConfig } from "drizzle-kit";
import path from "path";

const databaseUrl = process.env.SUPABASE_POSTGRES_URL;

if (!databaseUrl) {
  throw new Error("SUPABASE_POSTGRES_URL must be set before applying the schema.");
}

export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl,
  },
});

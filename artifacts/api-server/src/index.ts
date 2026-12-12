import app from "./app";
import { logger } from "./lib/logger";
import { runMigrations } from "stripe-replit-sync";
import { getStripeSync } from "./stripeClient";
import { startStripeOrderReconciliation } from "./lib/stripe-order-reconciler";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function initializeStripe(): Promise<void> {
  const databaseUrl = process.env.SUPABASE_POSTGRES_URL;
  if (!databaseUrl) {
    throw new Error("SUPABASE_POSTGRES_URL is required for Stripe.");
  }
  const host =
    process.env.REPLIT_DOMAINS?.split(",")[0]?.trim() ||
    process.env.REPLIT_DEV_DOMAIN?.trim();
  if (!host) {
    throw new Error("A Replit domain is required to configure Stripe webhooks.");
  }

  await runMigrations({ databaseUrl });
  const stripeSync = await getStripeSync();
  await stripeSync.findOrCreateManagedWebhook(
    `https://${host}/api/stripe/webhook`,
  );
  void stripeSync
    .syncBackfill({ object: "all" })
    .then(() => logger.info("Stripe data sync completed"))
    .catch((error: unknown) =>
      logger.error(
        {
          errorName: error instanceof Error ? error.name : "UnknownError",
        },
        "Stripe data sync failed",
      ),
    );
}

await initializeStripe();
startStripeOrderReconciliation();

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

import { ReplitConnectors } from "@replit/connectors-sdk";
import Stripe from "stripe";

type StripeConnectionSettings = {
  secret?: string;
  secret_key?: string;
};

export async function getUncachableStripeClient(): Promise<Stripe> {
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  if (!hostname) {
    throw new Error("The Stripe Replit connection is not configured.");
  }

  const headers = await new ReplitConnectors().getProxyHeaders("stripe");
  const response = await fetch(
    `https://${hostname}/api/v2/connection?include_secrets=true&connector_names=stripe`,
    { headers, signal: AbortSignal.timeout(10_000) },
  );
  if (!response.ok) {
    throw new Error(`Could not load the Stripe connection (${response.status}).`);
  }
  const data = (await response.json()) as {
    items?: Array<{ settings?: StripeConnectionSettings }>;
  };
  const secretKey = data.items?.[0]?.settings?.secret ??
    data.items?.[0]?.settings?.secret_key;
  if (!secretKey) {
    throw new Error("The connected Stripe account has no secret key configured.");
  }
  return new Stripe(secretKey);
}

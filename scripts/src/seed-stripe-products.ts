import { Pool } from "pg";
import { getUncachableStripeClient } from "./stripeClient";

type CatalogProduct = {
  id: string;
  name: string;
  description: string;
  image: string;
  price: string | number;
  stripe_product_id: string | null;
  stripe_price_id: string | null;
};

const currency = "kwd";

function toMinorUnits(priceKwd: number): number {
  if (!Number.isFinite(priceKwd) || priceKwd <= 0) {
    throw new Error("Product prices must be positive KWD amounts.");
  }
  return Math.round(priceKwd * 1000);
}

async function main(): Promise<void> {
  const databaseUrl = process.env.SUPABASE_POSTGRES_URL?.trim();
  if (!databaseUrl) {
    throw new Error("SUPABASE_POSTGRES_URL must be configured.");
  }
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });

  try {
    const stripe = await getUncachableStripeClient();
    const { rows: products } = await pool.query<CatalogProduct>(
      `SELECT id, name, description, image, price,
              stripe_product_id, stripe_price_id
       FROM public.products
       ORDER BY sort_order, id`,
    );
    let linked = 0;

    for (const product of products) {
      const amount = toMinorUnits(Number(product.price));
      let stripeProductId = product.stripe_product_id;
      let stripePriceId = product.stripe_price_id;

      if (stripeProductId) {
        const existing = await stripe.products
          .retrieve(stripeProductId)
          .catch(() => null);
        if (existing && !("deleted" in existing)) {
          stripeProductId = existing.id;
        } else {
          stripeProductId = null;
        }
      }
      if (!stripeProductId) {
        const existing = await stripe.products.search({
          query: `metadata['ghiras_product_id']:'${product.id.replaceAll("'", "\\'")}' AND active:'true'`,
          limit: 1,
        });
        stripeProductId = existing.data[0]?.id ?? null;
      }
      if (!stripeProductId) {
        const images = /^https?:\/\//i.test(product.image)
          ? [product.image]
          : [];
        const stripeProduct = await stripe.products.create(
          {
            name: product.name,
            description: product.description,
            images,
            metadata: { ghiras_product_id: product.id },
          },
          { idempotencyKey: `ghiras-product-${product.id}` },
        );
        stripeProductId = stripeProduct.id;
      }

      const existingPrice = stripePriceId
        ? await stripe.prices.retrieve(stripePriceId).catch(() => null)
        : null;
      const matchingPrice = (existingPrice &&
        existingPrice.active &&
        existingPrice.product === stripeProductId &&
        existingPrice.currency === currency &&
        existingPrice.unit_amount === amount
        ? existingPrice
        : null) ??
        (
          await stripe.prices.list({
            product: stripeProductId,
            active: true,
            limit: 100,
          })
        ).data.find(
          (price) =>
            price.currency === currency && price.unit_amount === amount,
        );

      const stripePrice =
        matchingPrice ??
        (await stripe.prices.create(
          {
            product: stripeProductId,
            unit_amount: amount,
            currency,
            metadata: { ghiras_product_id: product.id },
          },
          { idempotencyKey: `ghiras-price-${product.id}-${amount}-kwd` },
        ));
      stripePriceId = stripePrice.id;

      await pool.query(
        `UPDATE public.products
         SET stripe_product_id = $1,
             stripe_price_id = $2,
             updated_at = now()
         WHERE id = $3`,
        [stripeProductId, stripePriceId, product.id],
      );
      linked += 1;
    }

    console.log(`Linked ${linked} catalog products to Stripe Prices.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    "Stripe product synchronization failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});

import type Stripe from "stripe";
import { getStripeProductLinks, saveStripeProductLink } from "./order-creation";
import type { StoredOrderItem } from "@workspace/db";
import {
  STRIPE_CURRENCY,
  KWD_TO_AED_RATE,
  toStripeAedAmount,
} from "./stripe-pricing";

type StripeClient = Stripe;

function matchesLocalProduct(
  product: Stripe.Product,
  localProductId: string,
): boolean {
  const linkedId = product.metadata.ghiras_product_id;
  return !linkedId || linkedId === localProductId;
}

function sameStripeProduct(
  price: Stripe.Price,
  productId: string,
): boolean {
  return (
    (typeof price.product === "string"
      ? price.product
      : price.product.id) === productId
  );
}

export async function createAedCheckoutLineItems(
  stripe: StripeClient,
  orderItems: StoredOrderItem[],
): Promise<Stripe.Checkout.SessionCreateParams.LineItem[]> {
  const links = await getStripeProductLinks(
    orderItems.map((item) => item.productId),
  );

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];
  for (const item of orderItems) {
    const unitAmount = toStripeAedAmount(item.unitPrice);
    if (unitAmount < 1) {
      throw new RangeError(
        `The converted AED price for product ${item.productId} is below one fils.`,
      );
    }

    const link = links.get(item.productId);
    let product: Stripe.Product | null = null;
    if (link?.stripeProductId) {
      const retrieved = await stripe.products
        .retrieve(link.stripeProductId)
        .catch(() => null);
      if (
        retrieved &&
        !("deleted" in retrieved) &&
        matchesLocalProduct(retrieved, item.productId)
      ) {
        product = retrieved;
      }
    }

    if (!product) {
      const escapedProductId = item.productId.replaceAll("'", "\\'");
      const search = await stripe.products.search({
        query: `metadata['ghiras_product_id']:'${escapedProductId}'`,
        limit: 1,
      });
      product = search.data[0] ?? null;
    }

    if (!product) {
      const images = /^https?:\/\//i.test(item.image) ? [item.image] : [];
      product = await stripe.products.create(
        {
          name: item.name,
          images,
          metadata: {
            ghiras_product_id: item.productId,
            ghiras_price_currency: STRIPE_CURRENCY,
            ghiras_kwd_to_aed_rate: String(KWD_TO_AED_RATE),
          },
        },
        { idempotencyKey: `ghiras-product-aed-${item.productId}` },
      );
    } else if (!product.active || product.name !== item.name) {
      product = await stripe.products.update(product.id, {
        name: item.name,
        active: true,
      });
    }

    const matchesPrice = (price: Stripe.Price | null | undefined) =>
      Boolean(
        price &&
          price.active &&
          !price.recurring &&
          price.currency === STRIPE_CURRENCY &&
          price.unit_amount === unitAmount &&
          sameStripeProduct(price, product.id),
      );

    let price: Stripe.Price | null = null;
    if (link?.stripePriceId) {
      const existing = await stripe.prices
        .retrieve(link.stripePriceId)
        .catch(() => null);
      if (matchesPrice(existing)) price = existing;
    }

    if (!price) {
      const existingPrices = await stripe.prices.list({
        product: product.id,
        active: true,
        limit: 100,
      });
      price = existingPrices.data.find((candidate) =>
        matchesPrice(candidate),
      ) ?? null;
    }

    if (!price) {
      price = await stripe.prices.create(
        {
          product: product.id,
          unit_amount: unitAmount,
          currency: STRIPE_CURRENCY,
          metadata: {
            ghiras_product_id: item.productId,
            ghiras_kwd_to_aed_rate: String(KWD_TO_AED_RATE),
          },
        },
        {
          idempotencyKey: `ghiras-aed-price-${item.productId}-${unitAmount}`,
        },
      );
    }

    await saveStripeProductLink(item.productId, product.id, price.id);
    lineItems.push({ price: price.id, quantity: item.quantity });
  }

  return lineItems;
}

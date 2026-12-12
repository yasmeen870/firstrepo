export const STRIPE_CURRENCY = "aed";
export const KWD_TO_AED_RATE = 12;
export const AED_MINOR_UNITS_PER_DIRHAM = 100;
export const KWD_MINOR_UNITS_PER_DINAR = 1000;

export function toStripeAedAmount(amountKwd: number): number {
  if (!Number.isFinite(amountKwd) || amountKwd < 0) {
    throw new RangeError("KWD amount must be a finite non-negative number.");
  }
  const amountKwdFils = Math.round(
    amountKwd * KWD_MINOR_UNITS_PER_DINAR,
  );
  return Math.round(
    (amountKwdFils * KWD_TO_AED_RATE * AED_MINOR_UNITS_PER_DIRHAM) /
      KWD_MINOR_UNITS_PER_DINAR,
  );
}

export function toStripeAedOrderAmount(
  items: Array<{ unitPrice: number; quantity: number }>,
  discountAmountKwd: number,
): number {
  const itemsTotalAed = items.reduce((total, item) => {
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new RangeError("Order item quantity must be a positive integer.");
    }
    return total + toStripeAedAmount(item.unitPrice) * item.quantity;
  }, 0);
  const discountAed = toStripeAedAmount(discountAmountKwd);
  if (discountAed > itemsTotalAed) {
    throw new RangeError("Converted discount cannot exceed the item total.");
  }
  return itemsTotalAed - discountAed;
}

type StripeSessionForOrder = {
  status?: unknown;
  payment_status?: unknown;
  currency?: unknown;
  amount_total?: unknown;
  metadata?: unknown;
};

type StripeOrderAmounts = {
  orderId: number;
  orderItems: Array<{ unitPrice: number; quantity: number }>;
  discountAmount: number;
};

export function isMatchingStripeSession(
  input: StripeOrderAmounts & { session: StripeSessionForOrder },
): boolean {
  const metadata = input.session.metadata;
  const metadataOrderId =
    metadata && typeof metadata === "object" && "order_id" in metadata
      ? (metadata as Record<string, unknown>).order_id
      : null;
  return (
    input.session.currency === STRIPE_CURRENCY &&
    Number(input.session.amount_total) ===
      toStripeAedOrderAmount(input.orderItems, input.discountAmount) &&
    String(metadataOrderId) === String(input.orderId)
  );
}

export function isMatchingPaidSession(
  input: StripeOrderAmounts & { session: StripeSessionForOrder },
): boolean {
  return (
    input.session.status === "complete" &&
    input.session.payment_status === "paid" &&
    isMatchingStripeSession(input)
  );
}

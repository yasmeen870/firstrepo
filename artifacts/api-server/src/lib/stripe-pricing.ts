export const STRIPE_CURRENCY = "kwd";
export const KWD_MINOR_UNITS_PER_DINAR = 1000;

export function toStripeKwdAmount(amountKwd: number): number {
  if (!Number.isFinite(amountKwd) || amountKwd < 0) {
    throw new RangeError("KWD amount must be a finite non-negative number.");
  }
  return Math.round(amountKwd * KWD_MINOR_UNITS_PER_DINAR);
}

export function isMatchingPaidSession(input: {
  session: {
    status?: unknown;
    payment_status?: unknown;
    currency?: unknown;
    amount_total?: unknown;
    metadata?: unknown;
  };
  orderId: number;
  finalTotal: number;
}): boolean {
  const metadata = input.session.metadata;
  const metadataOrderId =
    metadata && typeof metadata === "object" && "order_id" in metadata
      ? (metadata as Record<string, unknown>).order_id
      : null;
  return (
    input.session.status === "complete" &&
    input.session.payment_status === "paid" &&
    input.session.currency === STRIPE_CURRENCY &&
    Number(input.session.amount_total) ===
      toStripeKwdAmount(input.finalTotal) &&
    String(metadataOrderId) === String(input.orderId)
  );
}

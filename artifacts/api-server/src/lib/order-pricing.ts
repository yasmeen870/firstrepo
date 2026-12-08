import type { RequestAuth } from "./supabase-auth";

export function getOrderUserId(requestAuth: RequestAuth): string | null {
  return requestAuth.kind === "authenticated" ? requestAuth.user.id : null;
}

export function calculateOrderTotals(
  originalTotal: number,
  userId: string | null,
  hasPreviousOrders: boolean,
) {
  const normalizedOriginalTotal = Number(originalTotal.toFixed(3));
  const discountAmount =
    userId && !hasPreviousOrders
      ? Math.round(Math.round(normalizedOriginalTotal * 1000) * 30 / 100) /
        1000
      : 0;
  const finalTotal = Number(
    (normalizedOriginalTotal - discountAmount).toFixed(3),
  );

  return {
    originalTotal: normalizedOriginalTotal,
    discountAmount,
    finalTotal,
  };
}

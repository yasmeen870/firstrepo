ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS original_total numeric(10, 3),
  ADD COLUMN IF NOT EXISTS discount_amount numeric(10, 3),
  ADD COLUMN IF NOT EXISTS final_total numeric(10, 3);

UPDATE public.orders
SET
  original_total = COALESCE(original_total, total),
  discount_amount = COALESCE(discount_amount, 0),
  final_total = COALESCE(final_total, total);

ALTER TABLE public.orders
  ALTER COLUMN original_total SET NOT NULL,
  ALTER COLUMN discount_amount SET DEFAULT 0,
  ALTER COLUMN discount_amount SET NOT NULL,
  ALTER COLUMN final_total SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_discount_values_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_discount_values_check
      CHECK (
        original_total >= 0
        AND discount_amount >= 0
        AND discount_amount <= original_total
        AND final_total = original_total - discount_amount
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_total_matches_final_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_total_matches_final_check
      CHECK (total = final_total);
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS orders_first_order_discount_per_user_idx
  ON public.orders (user_id)
  WHERE user_id IS NOT NULL AND discount_amount > 0;

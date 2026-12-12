ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS stripe_product_id text,
  ADD COLUMN IF NOT EXISTS stripe_price_id text;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_status varchar(32) NOT NULL DEFAULT 'not-required',
  ADD COLUMN IF NOT EXISTS stripe_checkout_session_id text,
  ADD COLUMN IF NOT EXISTS stripe_cancel_token uuid;

CREATE UNIQUE INDEX IF NOT EXISTS orders_stripe_checkout_session_id_idx
  ON public.orders (stripe_checkout_session_id)
  WHERE stripe_checkout_session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS orders_stripe_cancel_token_idx
  ON public.orders (stripe_cancel_token)
  WHERE stripe_cancel_token IS NOT NULL;

DROP INDEX IF EXISTS public.orders_first_order_discount_per_user_idx;

CREATE UNIQUE INDEX orders_first_order_discount_per_user_idx
  ON public.orders (user_id)
  WHERE user_id IS NOT NULL
    AND discount_amount > 0
    AND payment_status <> 'failed';

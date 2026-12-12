ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS guest_tracking_token_hash varchar(64),
  ADD COLUMN IF NOT EXISTS guest_tracking_expires_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS orders_guest_tracking_token_hash_idx
  ON public.orders (guest_tracking_token_hash)
  WHERE guest_tracking_token_hash IS NOT NULL;

-- Keep existing orders and their guest records; only change the account key type.
-- All current non-null order user IDs were verified as existing Supabase Auth UUIDs.
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_user_id_users_id_fk,
  DROP CONSTRAINT IF EXISTS orders_user_id_auth_users_fk;
DROP POLICY IF EXISTS orders_owner_read ON public.orders;

ALTER TABLE public.orders
  ALTER COLUMN user_id TYPE uuid USING NULLIF(user_id::text, '')::uuid;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_user_id_auth_users_fk
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.orders FROM anon, authenticated;
GRANT SELECT ON TABLE public.orders TO authenticated;
DROP POLICY IF EXISTS orders_owner_read ON public.orders;
CREATE POLICY orders_owner_read
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  email text,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.profiles FROM anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT UPDATE (full_name, phone) ON TABLE public.profiles TO authenticated;

DROP POLICY IF EXISTS profiles_owner_read ON public.profiles;
CREATE POLICY profiles_owner_read
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_owner_update ON public.profiles;
CREATE POLICY profiles_owner_update
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.touch_profile_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_profile_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_touch_updated_at ON public.profiles;
CREATE TRIGGER profiles_touch_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_profile_updated_at();

CREATE OR REPLACE FUNCTION public.sync_auth_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, full_name, email, phone)
  VALUES (
    NEW.id,
    NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''),
    NEW.email,
    NULLIF(NEW.phone, '')
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    full_name = COALESCE(
      NULLIF(EXCLUDED.full_name, ''),
      public.profiles.full_name
    ),
    email = EXCLUDED.email,
    updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_auth_user_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_profile_sync ON auth.users;
CREATE TRIGGER on_auth_user_profile_sync
  AFTER INSERT OR UPDATE OF email, raw_user_meta_data
  ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_auth_user_profile();

INSERT INTO public.profiles (user_id, full_name, email, phone)
SELECT
  u.id,
  NULLIF(u.raw_user_meta_data ->> 'full_name', ''),
  u.email,
  NULLIF(u.phone, '')
FROM auth.users AS u
ON CONFLICT (user_id) DO UPDATE
SET
  full_name = COALESCE(
    NULLIF(EXCLUDED.full_name, ''),
    public.profiles.full_name
  ),
  email = EXCLUDED.email,
  updated_at = now();

CREATE TABLE IF NOT EXISTS public.order_items (
  id bigserial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  item_index integer NOT NULL,
  product_id text,
  product_name text NOT NULL,
  image text,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(10, 3) NOT NULL CHECK (unit_price >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_items_order_item_index_unique UNIQUE (order_id, item_index)
);

CREATE INDEX IF NOT EXISTS order_items_user_id_idx
  ON public.order_items (user_id);
CREATE INDEX IF NOT EXISTS order_items_order_id_idx
  ON public.order_items (order_id);

INSERT INTO public.order_items (
  order_id, user_id, item_index, product_id, product_name, image, quantity, unit_price
)
SELECT
  o.id,
  o.user_id,
  (entry.ordinality - 1)::integer,
  NULLIF(entry.item ->> 'productId', ''),
  COALESCE(NULLIF(entry.item ->> 'name', ''), 'منتج'),
  NULLIF(entry.item ->> 'image', ''),
  (entry.item ->> 'quantity')::integer,
  (entry.item ->> 'unitPrice')::numeric(10, 3)
FROM public.orders AS o
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END
) WITH ORDINALITY AS entry(item, ordinality)
ON CONFLICT (order_id, item_index) DO NOTHING;

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.order_items FROM anon, authenticated;
GRANT SELECT ON TABLE public.order_items TO authenticated;
DROP POLICY IF EXISTS order_items_owner_read ON public.order_items;
CREATE POLICY order_items_owner_read
  ON public.order_items
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

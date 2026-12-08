-- Keep the existing orders table and its legacy records. The later account
-- migration converts user_id to uuid and links it directly to auth.users.
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.orders FROM anon, authenticated;
GRANT SELECT ON TABLE public.orders TO authenticated;

DROP POLICY IF EXISTS orders_owner_read ON public.orders;
CREATE POLICY orders_owner_read
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (user_id::text = (SELECT auth.uid())::text);

CREATE TABLE IF NOT EXISTS public.favorites (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id varchar(120) NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);

ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.favorites FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.favorites TO authenticated;

DROP POLICY IF EXISTS favorites_owner_read ON public.favorites;
CREATE POLICY favorites_owner_read
  ON public.favorites
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS favorites_owner_add ON public.favorites;
CREATE POLICY favorites_owner_add
  ON public.favorites
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS favorites_owner_remove ON public.favorites;
CREATE POLICY favorites_owner_remove
  ON public.favorites
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

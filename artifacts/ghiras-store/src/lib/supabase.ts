import { createClient } from '@supabase/supabase-js';

const supabaseUrl = __GHIRAS_SUPABASE_URL__;
const publishableKey = __GHIRAS_SUPABASE_PUBLISHABLE_KEY__;

if (!supabaseUrl || !publishableKey) {
  throw new Error(
    'The Supabase URL and publishable key are required for the live catalog.',
  );
}

export const supabase = createClient(supabaseUrl, publishableKey, {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false,
  },
});

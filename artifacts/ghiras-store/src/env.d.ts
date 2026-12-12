declare const __GHIRAS_SUPABASE_URL__: string;
declare const __GHIRAS_SUPABASE_PUBLISHABLE_KEY__: string;

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

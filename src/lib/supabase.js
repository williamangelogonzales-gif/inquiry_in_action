import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseKey &&
    !supabaseUrl.includes('your_project_url_here') &&
    !supabaseKey.includes('your_anon_key_here')
);

if (!isSupabaseConfigured) {
  console.warn(
    'Supabase credentials missing or still using placeholders in .env.local. App will run in local fallback mode until configured.'
  );
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey)
  : null;
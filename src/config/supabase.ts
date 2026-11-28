import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env.js";

export const supabase: SupabaseClient = createClient(
  env.supabaseUrl,
  env.supabaseAnonKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

export const getSupabaseStatus = () => ({
  configured: Boolean(env.supabaseUrl && env.supabaseAnonKey),
  serviceRoleConfigured: Boolean(env.supabaseServiceRoleKey),
});

import { createClient } from "@supabase/supabase-js";

import {
  getRequiredServerEnv,
  isSupabaseConfigured,
  isSupabaseRlsConfigured,
} from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

export function createSupabaseAdminClient() {
  return createClient<Database>(
    getRequiredServerEnv("SUPABASE_URL"),
    getRequiredServerEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      global: { headers: { "x-symbach-work": "2", "x-symbach-dates": "1", "x-symbach-links": "1", "x-symbach-icons": "1", "x-symbach-briefs": "1", "x-symbach-groups": "1", "x-symbach-order": "1", "x-symbach-stages": "1", "x-symbach-options": "1", "x-symbach-files": "1", "x-symbach-ad-views": "1", "x-symbach-group-visibility": "1", "x-symbach-appearance": "1", "x-symbach-inheritance": "1" } },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}

export function createSupabaseRlsClient(accessToken: string) {
  return createClient<Database>(
    getRequiredServerEnv("SUPABASE_URL"),
    getRequiredServerEnv("SUPABASE_ANON_KEY"),
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    },
  );
}

export function maybeCreateSupabaseAdminClient() {
  return isSupabaseConfigured() ? createSupabaseAdminClient() : null;
}

export function canCreateSupabaseRlsClient() {
  return isSupabaseRlsConfigured();
}

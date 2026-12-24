import { createClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/types"

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co"
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key"
const supabaseServiceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey

export const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder") &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.includes("placeholder"),
)

/**
 * Public Supabase client for Server Components
 */
export function createServerClient() {
  return createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
    },
  })
}

/**
 * Privileged Admin Supabase client using Service Role Key (Server-only, bypasses RLS)
 */
export function createAdminClient(userToken?: string) {
  return createClient<Database>(supabaseUrl, supabaseServiceKey, {
    // Khi không cấu hình service role, thực hiện truy vấn với quyền của người dùng.
    global: userToken && !process.env.SUPABASE_SERVICE_ROLE_KEY
      ? { headers: { Authorization: `Bearer ${userToken}` } }
      : undefined,
    auth: {
      persistSession: false,
    },
  })
}

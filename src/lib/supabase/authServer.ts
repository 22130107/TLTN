import { createServerClient, isSupabaseConfigured } from "@/lib/supabase/server"

export interface AuthenticatedServerUser {
  id: string
  email?: string
  accessToken: string
  appRole?: string
}

/**
 * Extract raw JWT access token from Authorization header or Supabase auth cookie.
 */
function extractBearerOrCookieToken(request: Request): string | null {
  const authHeader = request.headers.get("authorization")
  const bearerToken = authHeader?.replace(/^Bearer\s+/i, "").trim()
  if (bearerToken && bearerToken !== "undefined" && bearerToken !== "null") {
    return bearerToken
  }

  const cookieHeader = request.headers.get("cookie") || ""
  if (!cookieHeader) return null

  const match = cookieHeader.match(/sb-[^=]+-auth-token=([^;]+)/)
  if (!match) return null

  try {
    let raw = decodeURIComponent(match[1])
    if (raw.startsWith("base64-")) {
      raw = Buffer.from(raw.slice(7), "base64").toString("utf-8")
    }
    const parsed = JSON.parse(raw)
    const token = Array.isArray(parsed) ? parsed[0] : parsed?.access_token
    return typeof token === "string" && token.length > 0 ? token : null
  } catch {
    return null
  }
}

/**
 * Verify the caller's Supabase JWT server-side using supabase.auth.getUser(token).
 */
export async function getAuthenticatedServerUser(
  request: Request,
): Promise<AuthenticatedServerUser | null> {
  if (!isSupabaseConfigured) {
    return null
  }

  const token = extractBearerOrCookieToken(request)
  if (!token) {
    return null
  }

  try {
    const serverSupabase = createServerClient()
    const {
      data: { user },
      error,
    } = await serverSupabase.auth.getUser(token)

    if (error || !user) {
      return null
    }

    return {
      id: user.id,
      email: user.email,
      accessToken: token,
      appRole: user.app_metadata?.hyun_role,
    }
  } catch {
    return null
  }
}

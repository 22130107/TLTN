export { ChatRoom } from "./roomManager.ts"
import {
  getRecentMessages,
  saveMessage,
  getCoupleStatus,
  createCoupleRequest,
  acceptCoupleRequest,
  rejectCoupleRequest,
  cancelCoupleRequest,
  unpairCouple,
  updateAnniversary,
  isCoupleParticipant,
} from "./db.ts"
import type {
  Env,
  CoupleMessage,
  ExecutionContext,
} from "./types.ts"

// Delivery may fail after D1 commits. Keep the saved message available for history sync.
async function notifyRoom(env: Env, coupleId: string, message?: CoupleMessage) {
  if (!env.CHAT_ROOMS) return
  try {
    const room = env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(coupleId))
    const response = await room.fetch(message ? "https://room/message" : "https://room/close", {
      method: "POST",
      body: message ? JSON.stringify(message) : undefined,
    })
    if (!response.ok) console.error("Room notification failed", response.status)
  } catch (err) {
    console.error("Room notification failed", err)
  }
}

function getCorsHeaders(
  request?: Request,
  env?: Env,
): Record<string, string> {
  const requestOrigin = request?.headers.get("Origin")
  const allowedList = (env?.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

  if (requestOrigin && allowedList.includes(requestOrigin)) {
    return {
      "Access-Control-Allow-Origin": requestOrigin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Credentials": "true",
      Vary: "Origin",
    }
  }

  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  }
}

function jsonResponse(
  data: unknown,
  status = 200,
  request?: Request,
  env?: Env,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...getCorsHeaders(request, env),
    },
  })
}

async function parseBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T
  } catch {
    return null
  }
}

function isAuthEnforcementRequired(env: Env): boolean {
  return (
    env.ENVIRONMENT === "production" ||
    Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY)
  )
}

function extractRequestToken(request: Request, url: URL): string | null {
  const authHeader = request.headers.get("Authorization")
  if (authHeader) {
    const bearer = authHeader.replace(/^Bearer\s+/i, "").trim()
    if (bearer && bearer !== "undefined" && bearer !== "null") {
      return bearer
    }
  }

  const queryToken = url.searchParams.get("token")?.trim()
  if (queryToken && queryToken !== "undefined" && queryToken !== "null") {
    return queryToken
  }

  return null
}

/**
 * Verify a Supabase JWT via ${env.SUPABASE_URL}/auth/v1/user
 */
async function verifySupabaseJwt(
  request: Request,
  url: URL,
  env: Env,
): Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    if (env.ENVIRONMENT === "production") {
      return {
        ok: false,
        status: 503,
        error: "Auth configuration missing in production environment",
      }
    }
    return { ok: true, userId: "" }
  }

  const token = extractRequestToken(request, url)
  if (!token) {
    return { ok: false, status: 401, error: "Authentication token required" }
  }

  try {
    const authRes = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: env.SUPABASE_ANON_KEY,
      },
    })

    if (!authRes.ok) {
      return { ok: false, status: 401, error: "Invalid or expired token" }
    }

    const userData = (await authRes.json()) as { id?: string }
    if (!userData?.id) {
      return { ok: false, status: 401, error: "Invalid user identity" }
    }

    return { ok: true, userId: userData.id }
  } catch {
    return { ok: false, status: 401, error: "Token verification failed" }
  }
}

export default {
  async fetch(request: Request, env: Env = {}, ctx?: ExecutionContext) {
    try {
      return await handleRequest(request, env, ctx)
    } catch (error) {
      console.error("[Chat] Request failed", error)
      return jsonResponse({ success: false, error: "Dịch vụ chat tạm thời không khả dụng." }, 503, request, env)
    }
  },
}

async function handleRequest(
    request: Request,
    env: Env = {},
    ctx: ExecutionContext = {
      waitUntil: () => {},
      passThroughOnException: () => {},
    },
  ): Promise<Response> {
    // CORS Preflight Options
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: getCorsHeaders(request, env),
      })
    }

    const url = new URL(request.url)

    // Health check endpoint
    if (url.pathname === "/health" || url.pathname === "/") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return jsonResponse(
          {
            status: "ok",
            service: "HYUN Couple Cloudflare WebSocket Worker",
            timestamp: Date.now(),
          },
          200,
          request,
          env,
        )
      }
    }

    const enforceAuth = isAuthEnforcementRequired(env)

    // -------------------------------------------------------------
    // HTTP REST API Endpoints
    // -------------------------------------------------------------
    if (url.pathname.startsWith("/api/")) {
      const auth = enforceAuth
        ? await verifySupabaseJwt(request, url, env)
        : ({ ok: true, userId: "" } as const)

      if (!auth.ok) {
        return jsonResponse(
          { success: false, error: auth.error },
          auth.status,
          request,
          env,
        )
      }

      const verifiedUserId = auth.userId

      // GET /api/couple/status?userId=<id>
      if (url.pathname === "/api/couple/status") {
        if (request.method !== "GET") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const requestedUserId = url.searchParams.get("userId")
        const effectiveUserId = verifiedUserId || requestedUserId
        if (!effectiveUserId) {
          return jsonResponse(
            { success: false, error: "userId parameter is required" },
            400,
            request,
            env,
          )
        }
        if (
          verifiedUserId &&
          requestedUserId &&
          requestedUserId !== verifiedUserId
        ) {
          return jsonResponse(
            { success: false, error: "Unauthorized to access another user's status" },
            403,
            request,
            env,
          )
        }
        const status = await getCoupleStatus(env.CHAT_DB, effectiveUserId)
        return jsonResponse(
          {
            success: true,
            ...status,
          },
          200,
          request,
          env,
        )
      }

      // POST /api/couple/request
      if (url.pathname === "/api/couple/request") {
        if (request.method !== "POST") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const body = await parseBody<{
          senderId?: string
          receiverId?: string
        }>(request)
        if (!body) {
          return jsonResponse(
            { success: false, error: "Invalid JSON body" },
            400,
            request,
            env,
          )
        }
        if (verifiedUserId && body.senderId && body.senderId !== verifiedUserId) {
          return jsonResponse(
            { success: false, error: "Unauthorized sender identity" },
            403,
            request,
            env,
          )
        }
        const result = await createCoupleRequest(
          env.CHAT_DB,
          verifiedUserId || body.senderId || "",
          body.receiverId || "",
        )
        return jsonResponse(result, result.success ? 200 : 400, request, env)
      }

      // POST /api/couple/accept
      if (url.pathname === "/api/couple/accept") {
        if (request.method !== "POST") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const body = await parseBody<{
          requestId?: string
          userId?: string
        }>(request)
        if (!body) {
          return jsonResponse(
            { success: false, error: "Invalid JSON body" },
            400,
            request,
            env,
          )
        }
        if (verifiedUserId && body.userId && body.userId !== verifiedUserId) {
          return jsonResponse(
            { success: false, error: "Unauthorized user identity" },
            403,
            request,
            env,
          )
        }
        const result = await acceptCoupleRequest(
          env.CHAT_DB,
          body.requestId || "",
          verifiedUserId || body.userId || "",
        )
        return jsonResponse(result, result.success ? 200 : 400, request, env)
      }

      // POST /api/couple/reject
      if (url.pathname === "/api/couple/reject") {
        if (request.method !== "POST") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const body = await parseBody<{
          requestId?: string
          userId?: string
        }>(request)
        if (!body) {
          return jsonResponse(
            { success: false, error: "Invalid JSON body" },
            400,
            request,
            env,
          )
        }
        if (verifiedUserId && body.userId && body.userId !== verifiedUserId) {
          return jsonResponse(
            { success: false, error: "Unauthorized user identity" },
            403,
            request,
            env,
          )
        }
        const result = await rejectCoupleRequest(
          env.CHAT_DB,
          body.requestId || "",
          verifiedUserId || body.userId || "",
        )
        return jsonResponse(result, result.success ? 200 : 400, request, env)
      }

      // POST /api/couple/cancel
      if (url.pathname === "/api/couple/cancel") {
        if (request.method !== "POST") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const body = await parseBody<{
          requestId?: string
          userId?: string
        }>(request)
        if (!body) {
          return jsonResponse(
            { success: false, error: "Invalid JSON body" },
            400,
            request,
            env,
          )
        }
        if (verifiedUserId && body.userId && body.userId !== verifiedUserId) {
          return jsonResponse(
            { success: false, error: "Unauthorized user identity" },
            403,
            request,
            env,
          )
        }
        const result = await cancelCoupleRequest(
          env.CHAT_DB,
          body.requestId || "",
          verifiedUserId || body.userId || "",
        )
        return jsonResponse(result, result.success ? 200 : 400, request, env)
      }

      // POST /api/couple/unpair
      if (url.pathname === "/api/couple/unpair") {
        if (request.method !== "POST") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const body = await parseBody<{
          coupleId?: string
          userId?: string
        }>(request)
        if (!body) {
          return jsonResponse(
            { success: false, error: "Invalid JSON body" },
            400,
            request,
            env,
          )
        }
        if (verifiedUserId && body.userId && body.userId !== verifiedUserId) {
          return jsonResponse(
            { success: false, error: "Unauthorized user identity" },
            403,
            request,
            env,
          )
        }
        const result = await unpairCouple(
          env.CHAT_DB,
          body.coupleId || "",
          verifiedUserId || body.userId || "",
        )
        if (result.success && body.coupleId) await notifyRoom(env, body.coupleId)
        return jsonResponse(result, result.success ? 200 : 400, request, env)
      }

      // POST /api/couple/anniversary
      if (url.pathname === "/api/couple/anniversary") {
        if (request.method !== "POST") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const body = await parseBody<{
          coupleId?: string
          userId?: string
          anniversaryDate?: string
          date?: string
        }>(request)
        if (!body) {
          return jsonResponse(
            { success: false, error: "Invalid JSON body" },
            400,
            request,
            env,
          )
        }
        if (verifiedUserId && body.userId && body.userId !== verifiedUserId) {
          return jsonResponse(
            { success: false, error: "Unauthorized user identity" },
            403,
            request,
            env,
          )
        }
        const date = body.anniversaryDate || body.date || ""
        const result = await updateAnniversary(
          env.CHAT_DB,
          body.coupleId || "",
          verifiedUserId || body.userId || "",
          date,
        )
        return jsonResponse(result, result.success ? 200 : 400, request, env)
      }

      // POST /api/couple/message (HTTP fallback for sending messages)
      if (url.pathname === "/api/couple/message") {
        if (request.method !== "POST") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const body = await parseBody<{
          coupleId?: string
          senderId?: string
          text?: string
          clientId?: string
          type?: "text" | "heart" | "image"
        }>(request)
        if (!body || !body.coupleId) {
          return jsonResponse(
            { success: false, error: "Missing required fields" },
            400,
            request,
            env,
          )
        }
        if (verifiedUserId && body.senderId && body.senderId !== verifiedUserId) {
          return jsonResponse(
            { success: false, error: "Unauthorized sender identity" },
            403,
            request,
            env,
          )
        }
        const effectiveSenderId = verifiedUserId || body.senderId || ""
        if (!effectiveSenderId) {
          return jsonResponse(
            { success: false, error: "Missing senderId" },
            400,
            request,
            env,
          )
        }
        if (
          verifiedUserId &&
          !(await isCoupleParticipant(env.CHAT_DB, body.coupleId, verifiedUserId))
        ) {
          return jsonResponse(
            { success: false, error: "Unauthorized couple room access" },
            403,
            request,
            env,
          )
        }
        const cleanText = typeof body.text === "string" ? body.text.trim() : ""
        if (!cleanText || cleanText.length > 2000 ||
            (body.clientId !== undefined && !/^[a-zA-Z0-9_-]{8,80}$/.test(body.clientId))) {
          return jsonResponse(
            { success: false, error: "Nội dung hoặc mã tin nhắn không hợp lệ" },
            400,
            request,
            env,
          )
        }
        const msg: CoupleMessage = {
          id: body.clientId
            ? `msg-${body.coupleId}-${effectiveSenderId}-${body.clientId}`
            : `msg-${crypto.randomUUID()}`,
          couple_id: body.coupleId,
          sender_id: effectiveSenderId,
          text: cleanText,
          type: body.type || "text",
          status: "sent",
          created_at: Date.now(),
        }
        try {
          const message = await saveMessage(env.CHAT_DB, msg)
          await notifyRoom(env, body.coupleId, message)
          return jsonResponse({ success: true, message }, 200, request, env)
        } catch {
          return jsonResponse({ success: false, error: "Không thể lưu tin nhắn." }, 503, request, env)
        }
      }

      // GET /api/couple/messages?coupleId=<id>&limit=100 (HTTP fallback for history)
      if (url.pathname === "/api/couple/messages") {
        if (request.method !== "GET") {
          return jsonResponse(
            { success: false, error: "Method not allowed" },
            405,
            request,
            env,
          )
        }
        const coupleId = url.searchParams.get("coupleId")
        if (!coupleId) {
          return jsonResponse(
            { success: false, error: "coupleId parameter is required" },
            400,
            request,
            env,
          )
        }
        if (
          verifiedUserId &&
          !(await isCoupleParticipant(env.CHAT_DB, coupleId, verifiedUserId))
        ) {
          return jsonResponse(
            { success: false, error: "Unauthorized couple room access" },
            403,
            request,
            env,
          )
        }
        const rawLimit = parseInt(url.searchParams.get("limit") || "100", 10)
        const limit = Number.isFinite(rawLimit)
          ? Math.min(200, Math.max(1, rawLimit))
          : 100
        const messages = await getRecentMessages(env.CHAT_DB, coupleId, limit)
        return jsonResponse({ success: true, messages }, 200, request, env)
      }

      return jsonResponse({ success: false, error: "Not found" }, 404, request, env)
    }

    // -------------------------------------------------------------
    // WebSocket Upgrade Handler
    // -------------------------------------------------------------
    const upgradeHeader = request.headers.get("Upgrade")
    if (upgradeHeader !== "websocket") {
      return new Response("Expected Upgrade: websocket", {
        status: 426,
        headers: getCorsHeaders(request, env),
      })
    }

    const coupleId = url.searchParams.get("coupleId")
    const userId = url.searchParams.get("userId")

    if (!coupleId || !userId || coupleId.length > 100 || userId.length > 100) {
      return new Response(
        "Missing or invalid coupleId or userId query parameter",
        {
          status: 400,
          headers: getCorsHeaders(request, env),
        },
      )
    }

    if (enforceAuth) {
      const requestOrigin = request.headers.get("Origin")
      const allowedOrigins = (env.ALLOWED_ORIGINS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
      if (
        requestOrigin &&
        allowedOrigins.length > 0 &&
        !allowedOrigins.includes(requestOrigin)
      ) {
        return new Response("Untrusted WebSocket Origin", {
          status: 403,
          headers: getCorsHeaders(request, env),
        })
      }

      const auth = await verifySupabaseJwt(request, url, env)
      if (!auth.ok) {
        return new Response(auth.error, {
          status: auth.status,
          headers: getCorsHeaders(request, env),
        })
      }
      if (auth.userId !== userId) {
        return new Response("Unauthorized user identity", {
          status: 403,
          headers: getCorsHeaders(request, env),
        })
      }
      const isParticipant = await isCoupleParticipant(
        env.CHAT_DB,
        coupleId,
        auth.userId,
      )
      if (!isParticipant) {
        return new Response("Unauthorized couple room access", {
          status: 403,
          headers: getCorsHeaders(request, env),
        })
      }
    }

    if (!env.CHAT_ROOMS) return new Response("Chat rooms unavailable", { status: 503 })
    const room = env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(coupleId))
    const params = new URLSearchParams({ coupleId, userId })
    return room.fetch(`https://room/connect?${params}`, { headers: { Upgrade: "websocket" } })
}

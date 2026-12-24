export const dynamic = "force-dynamic"

import { NextRequest, NextResponse } from "next/server"
import { createAdminClient, isSupabaseConfigured } from "@/lib/supabase/server"
import { getAuthenticatedServerUser } from "@/lib/supabase/authServer"

interface LocalProfile {
  id: string
  display_name: string
  avatar_url: string
  location_name?: string | null
  latitude?: number | null
  longitude?: number | null
}

interface LocalCouple {
  id: string
  user_1: string
  user_2: string
  anniversary_date: string
  nickname_1?: string | null
  nickname_2?: string | null
  status: "active" | "separated"
  created_at: number
  updated_at: number
  partner?: LocalProfile
}

interface LocalRequest {
  id: string
  sender_id: string
  receiver_id: string
  status: "pending" | "accepted" | "rejected" | "canceled"
  created_at: number
  updated_at: number
  sender_profile?: LocalProfile
  receiver_profile?: LocalProfile
}

function workerFailure(result: { status: number; data: any }) {
  return NextResponse.json(
    { success: false, error: result.data?.error || "Chưa kết nối được máy chủ chat. Hãy thử lại." },
    { status: result.status >= 400 ? result.status : 503 },
  )
}

const CF_WORKER_HTTP_URL =
  process.env.CF_CHAT_WORKER_URL ||
  process.env.NEXT_PUBLIC_CF_CHAT_HTTP_URL ||
  "http://127.0.0.1:8787"

/**
 * Kiểm tra xem người dùng có phải là 1 trong 2 người thuộc cặp đôi này hay không
 */
async function isCoupleParticipant(
  coupleId: string,
  userId: string,
  authHeader: string,
): Promise<boolean> {
  // 1. Kiểm tra qua Cloudflare Worker (nguồn dữ liệu chính)
  try {
    const workerRes = await forwardToWorker(
      `/api/couple/status?userId=${encodeURIComponent(userId)}`,
      "GET",
      undefined,
      authHeader,
    )
    if (workerRes.ok && workerRes.data?.success) {
      const activeCouple = workerRes.data.couple
      if (
        activeCouple &&
        activeCouple.id === coupleId &&
        (activeCouple.user_1 === userId || activeCouple.user_2 === userId)
      ) {
        return true
      }
      return false
    }
  } catch (err) {
    console.warn("[isCoupleParticipant] Cloudflare check error:", err)
  }

  return false
}

/**
 * Lấy thông tin hồ sơ rút gọn (không lộ PII email/phone) bằng Admin Client trên server
 */
async function getProfile(userIdOrEmail: string, includeLocation = false): Promise<LocalProfile | null> {
  try {
    const adminSupabase = createAdminClient()
    const trimmed = userIdOrEmail.trim()
    const isEmail = trimmed.includes("@")
    const lookup = (columns: string) => {
      const query = adminSupabase.from("profiles").select(columns)
      return isEmail
        ? query.eq("email", trimmed.toLowerCase()).maybeSingle()
        : query.eq("id", trimmed).maybeSingle()
    }
    const basic = "id, display_name, avatar_url"
    let result = await lookup(includeLocation ? basic + ", location_name, latitude, longitude" : basic)
    if (includeLocation && result.error) result = await lookup(basic)
    const { data, error } = result
    if (error || !data) {
      return null
    }

    const row = data as unknown as {
      id: string
      display_name: string | null
      avatar_url: string | null
      location_name?: string | null
      latitude?: number | null
      longitude?: number | null
    }

    if (!includeLocation) {
      return {
        id: row.id,
        display_name: row.display_name || "Thực khách HYUN",
        avatar_url: row.avatar_url || "/img/profile-avatar.png",
      }
    }
    let location_name = row.location_name || null
    let latitude = row.latitude ? Number(row.latitude) : null
    let longitude = row.longitude ? Number(row.longitude) : null

    // Nếu chưa có vị trí trong bảng profiles, thử truy vấn Auth user_metadata
    if (row.location_name !== "" && (!location_name || !latitude || !longitude) && row.id) {
      try {
        const { data: authUserData } =
          await adminSupabase.auth.admin.getUserById(row.id)
        const meta = authUserData?.user?.user_metadata || {}
        if (!location_name && meta.location_name) location_name = meta.location_name
        if (!latitude && meta.latitude) latitude = Number(meta.latitude)
        if (!longitude && meta.longitude) longitude = Number(meta.longitude)
      } catch {}
    }

    return {
      id: row.id,
      display_name: row.display_name || "Thực khách HYUN",
      avatar_url: row.avatar_url || "/img/profile-avatar.png",
      location_name: location_name || null,
      latitude: latitude || null,
      longitude: longitude || null,
    }
  } catch (err) {
    console.warn("[API Couple] Failed to query Supabase profile:", err)
    return null
  }
}

/**
 * Chuyển tiếp request đến Cloudflare Worker kèm Bearer token đã xác thực
 */
async function forwardToWorker(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
  authHeader?: string | null,
): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 8000)

    const url = `${CF_WORKER_HTTP_URL}${path}`
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    }
    if (authHeader) {
      headers["Authorization"] = authHeader
    }

    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })

    clearTimeout(timeoutId)
    const data = await res.json()
    return { ok: res.ok, status: res.status, data }
  } catch {
    return { ok: false, status: 503, data: null }
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ action: string }> },
) {
  if (!isSupabaseConfigured) {
    return NextResponse.json(
      { success: false, error: "Hệ thống xác thực chưa được cấu hình." },
      { status: 503 },
    )
  }

  const authUser = await getAuthenticatedServerUser(req)
  if (!authUser) {
    return NextResponse.json(
      {
        success: false,
        error: "Yêu cầu đăng nhập tài khoản để truy cập tính năng cặp đôi.",
      },
      { status: 401 },
    )
  }

  const authHeader = `Bearer ${authUser.accessToken}`
  const { action } = await context.params
  const endpoint = action
  const { searchParams } = new URL(req.url)

  // 1. GET /api/couple/status?userId=<id>
  if (endpoint === "status") {
    const requestedUserId = searchParams.get("userId")
    if (requestedUserId && requestedUserId !== authUser.id) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Từ chối truy cập: Bạn không được phép xem thông tin của tài khoản khác.",
        },
        { status: 403 },
      )
    }

    const userId = authUser.id

    const workerRes = await forwardToWorker(
      `/api/couple/status?userId=${encodeURIComponent(userId)}`,
      "GET",
      undefined,
      authHeader,
    )

    let couple: LocalCouple | null = null
    let incomingRequests: LocalRequest[] = []
    let outgoingRequests: LocalRequest[] = []

    if (workerRes.ok && workerRes.data?.success) {
      couple = workerRes.data.couple || null
      incomingRequests = workerRes.data.incomingRequests || []
      outgoingRequests = workerRes.data.outgoingRequests || []
    } else {
      return workerFailure(workerRes)
    }

    if (couple) {
      const partnerId = couple.user_1 === userId ? couple.user_2 : couple.user_1
      const partnerProfile = await getProfile(partnerId, true)
      couple.partner = partnerProfile || {
        id: partnerId,
        display_name: "Người thương",
        avatar_url: "/img/profile-avatar.png",
      }
    }

    const [enrichedIncoming, enrichedOutgoing] = await Promise.all([
      Promise.all(
        incomingRequests.map(async (item) => {
          const senderProfile = await getProfile(item.sender_id)
          return {
            ...item,
            sender_profile: senderProfile || {
              id: item.sender_id,
              display_name: "Người dùng",
              avatar_url: "/img/profile-avatar.png",
            },
          }
        }),
      ),
      Promise.all(
        outgoingRequests.map(async (item) => {
          const receiverProfile = await getProfile(item.receiver_id)
          return {
            ...item,
            receiver_profile: receiverProfile || {
              id: item.receiver_id,
              display_name: "Đối phương",
              avatar_url: "/img/profile-avatar.png",
            },
          }
        }),
      ),
    ])

    return NextResponse.json({
      success: true,
      couple,
      incomingRequests: enrichedIncoming,
      outgoingRequests: enrichedOutgoing,
    })
  }

  // 2. GET /api/couple/messages?coupleId=<id>&limit=100
  if (endpoint === "messages") {
    const coupleId = searchParams.get("coupleId")
    if (!coupleId) {
      return NextResponse.json(
        { success: false, error: "coupleId query parameter is required" },
        { status: 400 },
      )
    }

    const isMember = await isCoupleParticipant(coupleId, authUser.id, authHeader)
    if (!isMember) {
      return NextResponse.json(
        {
          success: false,
          error: "Từ chối truy cập: Bạn không thuộc phòng chat cặp đôi này.",
        },
        { status: 403 },
      )
    }

    const rawLimit = parseInt(searchParams.get("limit") || "100", 10)
    const limit = Number.isFinite(rawLimit)
      ? Math.min(200, Math.max(1, rawLimit))
      : 100

    const workerRes = await forwardToWorker(
      `/api/couple/messages?coupleId=${encodeURIComponent(coupleId)}&limit=${limit}`,
      "GET",
      undefined,
      authHeader,
    )

    if (workerRes.ok && workerRes.data?.success) {
      return NextResponse.json(workerRes.data)
    }

    return workerFailure(workerRes)
  }

  return NextResponse.json(
    { success: false, error: "Endpoint not found" },
    { status: 404 },
  )
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ action: string }> },
) {
  if (!isSupabaseConfigured) {
    return NextResponse.json(
      { success: false, error: "Hệ thống xác thực chưa được cấu hình." },
      { status: 503 },
    )
  }

  const authUser = await getAuthenticatedServerUser(req)
  if (!authUser) {
    return NextResponse.json(
      {
        success: false,
        error: "Yêu cầu đăng nhập tài khoản để thực hiện thao tác này.",
      },
      { status: 401 },
    )
  }

  const authHeader = `Bearer ${authUser.accessToken}`
  const { action } = await context.params
  const endpoint = action

  let body: any = {}
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON body" },
      { status: 400 },
    )
  }

  // Reject identity spoofing attempts when caller supplies a mismatched ID
  if (
    (body.userId && body.userId !== authUser.id) ||
    (body.senderId && body.senderId !== authUser.id)
  ) {
    return NextResponse.json(
      {
        success: false,
        error: "Từ chối truy cập: Danh tính không khớp với phiên đăng nhập.",
      },
      { status: 403 },
    )
  }

  // 1. POST /api/couple/request
  if (endpoint === "request") {
    const senderId = authUser.id
    const target = typeof body.target === "string" ? body.target.trim() : ""

    if (!target) {
      return NextResponse.json(
        { success: false, error: "User ID/Email người nhận là bắt buộc." },
        { status: 400 },
      )
    }

    const targetProfile = await getProfile(target)
    if (!targetProfile) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Không tìm thấy tài khoản người dùng với thông tin này. Vui lòng kiểm tra lại ID hoặc Email.",
        },
        { status: 404 },
      )
    }

    const receiverId = targetProfile.id
    if (senderId === receiverId) {
      return NextResponse.json(
        { success: false, error: "Bạn không thể tự kết nối với chính mình." },
        { status: 400 },
      )
    }

    const workerRes = await forwardToWorker(
      "/api/couple/request",
      "POST",
      { senderId, receiverId },
      authHeader,
    )

    if (workerRes.ok && workerRes.data?.success) {
      return NextResponse.json({
        ...workerRes.data,
        receiver_profile: targetProfile,
      })
    }
    return workerFailure(workerRes)
  }

  // 2. POST /api/couple/accept
  if (endpoint === "accept") {
    const requestId =
      typeof body.requestId === "string" ? body.requestId.trim() : ""
    const userId = authUser.id

    if (!requestId) {
      return NextResponse.json(
        { success: false, error: "requestId là bắt buộc." },
        { status: 400 },
      )
    }

    const workerRes = await forwardToWorker(
      "/api/couple/accept",
      "POST",
      { requestId, userId },
      authHeader,
    )

    if (workerRes.ok && workerRes.data?.success) {
      return NextResponse.json(workerRes.data)
    }
    return workerFailure(workerRes)
  }

  // 3. POST /api/couple/reject
  if (endpoint === "reject") {
    const requestId =
      typeof body.requestId === "string" ? body.requestId.trim() : ""
    const userId = authUser.id

    if (!requestId) {
      return NextResponse.json(
        { success: false, error: "requestId là bắt buộc." },
        { status: 400 },
      )
    }

    const workerRes = await forwardToWorker(
      "/api/couple/reject",
      "POST",
      { requestId, userId },
      authHeader,
    )

    if (workerRes.ok && workerRes.data?.success) {
      return NextResponse.json(workerRes.data)
    }
    return workerFailure(workerRes)
  }

  // 4. POST /api/couple/cancel
  if (endpoint === "cancel") {
    const requestId =
      typeof body.requestId === "string" ? body.requestId.trim() : ""
    const userId = authUser.id

    if (!requestId) {
      return NextResponse.json(
        { success: false, error: "requestId là bắt buộc." },
        { status: 400 },
      )
    }

    const workerRes = await forwardToWorker(
      "/api/couple/cancel",
      "POST",
      { requestId, userId },
      authHeader,
    )

    if (workerRes.ok && workerRes.data?.success) {
      return NextResponse.json(workerRes.data)
    }
    return workerFailure(workerRes)
  }

  // 5. POST /api/couple/unpair
  if (endpoint === "unpair") {
    const coupleId =
      typeof body.coupleId === "string" ? body.coupleId.trim() : ""
    const userId = authUser.id

    if (!coupleId) {
      return NextResponse.json(
        { success: false, error: "coupleId là bắt buộc." },
        { status: 400 },
      )
    }

    const isMember = await isCoupleParticipant(coupleId, userId, authHeader)
    if (!isMember) {
      return NextResponse.json(
        {
          success: false,
          error: "Từ chối truy cập: Bạn không thuộc mối quan hệ cặp đôi này.",
        },
        { status: 403 },
      )
    }

    const workerRes = await forwardToWorker(
      "/api/couple/unpair",
      "POST",
      { coupleId, userId },
      authHeader,
    )

    if (workerRes.ok && workerRes.data?.success) {
      return NextResponse.json(workerRes.data)
    }
    return workerFailure(workerRes)
  }

  // 6. POST /api/couple/anniversary
  if (endpoint === "anniversary") {
    const coupleId =
      typeof body.coupleId === "string" ? body.coupleId.trim() : ""
    const date = typeof body.date === "string" ? body.date.trim() : ""
    const userId = authUser.id

    if (!coupleId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        {
          success: false,
          error: "coupleId và ngày kỷ niệm hợp lệ (YYYY-MM-DD) là bắt buộc.",
        },
        { status: 400 },
      )
    }

    const isMember = await isCoupleParticipant(coupleId, userId, authHeader)
    if (!isMember) {
      return NextResponse.json(
        {
          success: false,
          error: "Từ chối truy cập: Bạn không thuộc cặp đôi này.",
        },
        { status: 403 },
      )
    }

    const workerRes = await forwardToWorker(
      "/api/couple/anniversary",
      "POST",
      { coupleId, userId, date },
      authHeader,
    )

    if (workerRes.ok && workerRes.data?.success) {
      return NextResponse.json(workerRes.data)
    }
    return workerFailure(workerRes)
  }

  // 7. POST /api/couple/message
  if (endpoint === "message") {
    const coupleId =
      typeof body.coupleId === "string" ? body.coupleId.trim() : ""
    const text = typeof body.text === "string" ? body.text.trim() : ""
    const type = body.type === "heart" || body.type === "image" ? body.type : "text"
    const senderId = authUser.id

    if (!coupleId || (type === "text" && !text) || text.length > 2000) {
      return NextResponse.json(
        {
          success: false,
          error:
            "coupleId và nội dung tin nhắn hợp lệ (tối đa 2000 ký tự) là bắt buộc.",
        },
        { status: 400 },
      )
    }

    const isMember = await isCoupleParticipant(coupleId, senderId, authHeader)
    if (!isMember) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Từ chối truy cập: Bạn không có quyền gửi tin nhắn vào phòng chat này.",
        },
        { status: 403 },
      )
    }

    const workerRes = await forwardToWorker(
      "/api/couple/message",
      "POST",
      { coupleId, senderId, text, type, clientId: body.clientId },
      authHeader,
    )

    if (workerRes.ok && workerRes.data?.success) {
      return NextResponse.json(workerRes.data)
    }
    return workerFailure(workerRes)
  }

  return NextResponse.json(
    { success: false, error: "Endpoint not found" },
    { status: 404 },
  )
}

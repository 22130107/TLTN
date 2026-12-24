import { supabase } from "@/lib/supabase/client"
import type {
  Couple,
  CoupleRequest,
  CoupleMessage,
} from "@/types/couple"

/**
 * Trợ thủ lấy Authorization headers chứa Supabase Access Token
 */
async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  }
  try {
    let { data } = await supabase.auth.getSession()
    let session = data?.session

    // Chủ động refresh session nếu token đã hết hạn hoặc sắp hết hạn (trong 60 giây)
    if (session) {
      const nowSeconds = Math.floor(Date.now() / 1000)
      if (session.expires_at && session.expires_at <= nowSeconds + 60) {
        const { data: refreshed, error } = await supabase.auth.refreshSession()
        if (!error && refreshed?.session) {
          session = refreshed.session
        }
      }
    }

    if (session?.access_token) {
      headers["Authorization"] = `Bearer ${session.access_token}`
    }
  } catch {}
  return headers
}

/**
 * Lấy toàn bộ trạng thái cặp đôi trong một lần gọi API (Active couple, Incoming, Outgoing)
 */
export async function getCoupleFullStatus(
  userId: string,
): Promise<{
  couple: Couple | null
  incomingRequests: CoupleRequest[]
  outgoingRequests: CoupleRequest[]
}> {
  try {
    const headers = await getAuthHeaders()

    if (!headers.Authorization) throw new Error("Vui lòng đăng nhập lại.")

    const res = await fetch(
      `/api/couple/status?userId=${encodeURIComponent(userId)}`,
      {
        method: "GET",
        headers,
        cache: "no-store",
      },
    )

    if (!res.ok) throw new Error("Không thể kết nối dịch vụ cặp đôi.")

    const data = await res.json()
    if (!data.success) {
      throw new Error(data.error || "Không thể tải trạng thái cặp đôi")
    }

    return {
      couple: data.couple || null,
      incomingRequests: data.incomingRequests || [],
      outgoingRequests: data.outgoingRequests || [],
    }
  } catch (err) {
    throw err instanceof Error ? err : new Error("Không tải được trạng thái cặp đôi.")
  }
}

/**
 * Lấy mối quan hệ cặp đôi đang active của một người dùng
 */
export async function getActiveCouple(userId: string): Promise<Couple | null> {
  const status = await getCoupleFullStatus(userId)
  return status.couple
}

/**
 * Lấy danh sách các lời mời ghép đôi đang chờ gửi đến người dùng
 */
export async function getPendingIncomingRequests(
  userId: string,
): Promise<CoupleRequest[]> {
  const status = await getCoupleFullStatus(userId)
  return status.incomingRequests
}

/**
 * Lấy danh sách các lời mời ghép đôi người dùng đã gửi và đang chờ duyệt
 */
export async function getPendingOutgoingRequests(
  userId: string,
): Promise<CoupleRequest[]> {
  const status = await getCoupleFullStatus(userId)
  return status.outgoingRequests
}

/**
 * Gửi lời mời ghép đôi qua User ID hoặc Email của đối phương
 */
export async function sendCoupleRequest(
  senderId: string,
  target: string,
): Promise<{ success: boolean; error?: string; request?: CoupleRequest }> {
  try {
    const trimmedTarget = target.trim()
    if (!trimmedTarget) {
      return {
        success: false,
        error: "Vui lòng nhập User ID hoặc Email của đối phương",
      }
    }

    const res = await fetch("/api/couple/request", {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ senderId, target: trimmedTarget }),
    })

    const data = await res.json()
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || "Gửi lời mời thất bại" }
    }

    return {
      success: true,
      request: data.request,
    }
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Đã xảy ra lỗi không xác định"
    return { success: false, error: message }
  }
}

/**
 * Chấp nhận lời mời ghép đôi
 */
export async function acceptCoupleRequest(
  requestId: string,
  currentUserId: string,
): Promise<{ success: boolean; couple?: Couple; error?: string }> {
  try {
    const res = await fetch("/api/couple/accept", {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ requestId, userId: currentUserId }),
    })

    const data = await res.json()
    if (!res.ok || !data.success) {
      return {
        success: false,
        error: data.error || "Chấp nhận lời mời thất bại",
      }
    }

    return {
      success: true,
      couple: data.couple,
    }
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Đã xảy ra lỗi khi chấp nhận lời mời"
    return { success: false, error: message }
  }
}

/**
 * Từ chối lời mời ghép đôi
 */
export async function rejectCoupleRequest(
  requestId: string,
  currentUserId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch("/api/couple/reject", {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ requestId, userId: currentUserId }),
    })

    const data = await res.json()
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || "Từ chối lời mời thất bại" }
    }

    return { success: true }
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Lỗi khi từ chối lời mời"
    return { success: false, error: message }
  }
}

/**
 * Hủy lời mời đã gửi
 */
export async function cancelCoupleRequest(
  requestId: string,
  currentUserId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch("/api/couple/cancel", {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ requestId, userId: currentUserId }),
    })

    const data = await res.json()
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || "Hủy lời mời thất bại" }
    }

    return { success: true }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi khi hủy lời mời"
    return { success: false, error: message }
  }
}

/**
 * Hủy ghép đôi (Unpair)
 */
export async function unpairCouple(
  coupleId: string,
  currentUserId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch("/api/couple/unpair", {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ coupleId, userId: currentUserId }),
    })

    const data = await res.json()
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || "Hủy ghép đôi thất bại" }
    }

    return { success: true }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi khi hủy ghép đôi"
    return { success: false, error: message }
  }
}

/**
 * Cập nhật ngày kỷ niệm
 */
export async function updateAnniversaryDate(
  coupleId: string,
  currentUserId: string,
  newDate: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch("/api/couple/anniversary", {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ coupleId, userId: currentUserId, date: newDate }),
    })

    const data = await res.json()
    if (!res.ok || !data.success) {
      return {
        success: false,
        error: data.error || "Cập nhật ngày kỷ niệm thất bại",
      }
    }

    return { success: true }
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Lỗi khi cập nhật ngày kỷ niệm"
    return { success: false, error: message }
  }
}

/**
 * Lấy danh sách tin nhắn gần nhất qua HTTP
 */
export async function fetchCoupleMessages(
  coupleId: string,
  limit = 100,
): Promise<CoupleMessage[]> {
  const res = await fetch(
    `/api/couple/messages?coupleId=${encodeURIComponent(coupleId)}&limit=${limit}`,
    { headers: await getAuthHeaders(), cache: "no-store" },
  )
  const data = await res.json()
  if (!res.ok || !data.success || !Array.isArray(data.messages)) {
    throw new Error("Không tải được tin nhắn.")
  }
  return data.messages
}

/**
 * Gửi tin nhắn qua HTTP (khi WebSocket gián đoạn)
 */
export async function sendCoupleMessageHttp(
  coupleId: string,
  senderId: string,
  text: string,
  type: "text" | "heart" = "text",
  clientId?: string,
): Promise<{ success: boolean; message?: CoupleMessage; error?: string }> {
  try {
    const res = await fetch("/api/couple/message", {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ coupleId, senderId, text, type, clientId }),
    })
    const data = await res.json()
    return data
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : "Không thể gửi tin nhắn qua HTTP",
    }
  }
}

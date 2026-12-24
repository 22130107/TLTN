import { supabase } from "@/lib/supabase/client"
import type { Database } from "@/lib/supabase/types"

export type ScheduleStatusType = Database["public"]["Enums"]["schedule_status_enum"]

export interface UpdateScheduleInput {
  placeId?: string
  itineraryId?: string | null
  scheduledDate?: string
  timeSlot?: string
  partySize?: number
  status?: ScheduleStatusType
  notes?: string
}

async function getAuthHeader(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    return token ? { Authorization: `Bearer ${token}` } : {}
  } catch {
    return {}
  }
}

/**
 * Cập nhật thông tin lịch hẹn trong Supabase DB
 * Ưu tiên gọi Server API (/api/schedules) để tránh bị chặn bởi RLS
 */
export async function updateScheduleInDb(
  id: string,
  input: UpdateScheduleInput,
): Promise<{ success: boolean; error?: string }> {
  // 1. Thử qua Server API
  try {
    const authHeader = await getAuthHeader()
    const res = await fetch("/api/schedules", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...authHeader,
      },
      body: JSON.stringify({ id, ...input }),
    })

    const data = await res.json()
    if (res.ok && data.success) return { success: true }
    return { success: false, error: data.error || "Không thể cập nhật lịch hẹn" }
  } catch {
    return { success: false, error: "Không thể kết nối để cập nhật lịch hẹn." }
  }
}

/**
 * Xóa vĩnh viễn 1 điểm hẹn khỏi Supabase DB
 * Ưu tiên gọi Server API (/api/schedules) để tránh bị chặn bởi RLS
 */
export async function deleteScheduleInDb(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  // 1. Thử qua Server API
  try {
    const authHeader = await getAuthHeader()
    const res = await fetch(`/api/schedules?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: authHeader,
    })

    if (res.ok) {
      const data = await res.json()
      if (data.success) {
        return { success: true }
      }
      return { success: false, error: data.error || "Không thể xóa lịch hẹn" }
    }
  } catch (apiErr) {
    console.warn("[scheduleClientService] DELETE fallback to direct client:", apiErr)
  }

  // 2. Fallback Supabase Client
  try {
    const { error } = await supabase.from("schedules").delete().eq("id", id)

    if (error) {
      console.error("[scheduleClientService] delete error:", error)
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Lỗi không xác định khi xóa lịch hẹn",
    }
  }
}

/**
 * Xóa toàn bộ lịch trình hiện tại của người dùng (làm sạch để bắt đầu tour mới)
 */
export async function clearAllUserSchedulesInDb(): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const authHeader = await getAuthHeader()
    const res = await fetch("/api/schedules?action=clear_all", {
      method: "DELETE",
      headers: authHeader,
    })

    if (res.ok) {
      const data = await res.json()
      if (data.success) {
        return { success: true }
      }
      return {
        success: false,
        error: data.error || "Không thể làm sạch lịch trình",
      }
    }

    // Fallback qua client Supabase
    const { data: sessionData } = await supabase.auth.getSession()
    const userId = sessionData?.session?.user?.id
    if (userId) {
      const { error } = await supabase
        .from("schedules")
        .delete()
        .eq("user_id", userId)
      if (error) return { success: false, error: error.message }
      return { success: true }
    }

    return { success: false, error: "Chưa đăng nhập" }
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Lỗi không xác định khi làm sạch lịch trình",
    }
  }
}

export interface CreateScheduleInput {
  userId: string
  placeId: string
  itineraryId?: string | null
  scheduledDate: string
  timeSlot: string
  partySize: number
  status?: ScheduleStatusType | string
  notes?: string
}

/**
 * Tạo hàng loạt nhiều chặng lịch hẹn (ví dụ toàn bộ 2 - 3 chặng của một buổi hẹn)
 */
export async function createBatchSchedulesInDb(
  items: CreateScheduleInput[],
): Promise<{ success: boolean; insertedCount: number; error?: string }> {
  if (!items || items.length === 0) {
    return { success: true, insertedCount: 0 }
  }

  const result = await insertSchedules(items)
  return { ...result, insertedCount: result.ids.length }
}

// Chỉ gửi một lần. Gửi lại khi mất phản hồi có thể tạo trùng cả tour.
async function insertSchedules(items: CreateScheduleInput[]): Promise<{
  success: boolean
  ids: string[]
  error?: string
}> {
  try {
    const res = await fetch("/api/schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await getAuthHeader()) },
      body: JSON.stringify({ items }),
    })
    const data = await res.json()
    if (!res.ok || !data.success || data.ids?.length !== items.length) {
      return { success: false, ids: [], error: data.error || "Không thể lưu đủ điểm đến." }
    }
    return { success: true, ids: data.ids }
  } catch {
    return { success: false, ids: [], error: "Mất kết nối. Hãy kiểm tra lịch đã lưu trước khi thử lại." }
  }
}

export async function createScheduleInDb(
  item: CreateScheduleInput,
): Promise<{ success: boolean; id?: string; error?: string }> {
  const result = await insertSchedules([item])
  return { success: result.success, id: result.ids[0], error: result.error }
}

/**
 * Chuyển đổi trạng thái nhanh (Sắp tới <-> Đã ghé)
 */
export async function toggleScheduleStatusInDb(
  id: string,
  currentStatus: ScheduleStatusType | string,
): Promise<{ success: boolean; newStatus: ScheduleStatusType; error?: string }> {
  const newStatus: ScheduleStatusType =
    currentStatus === "completed" ? "confirmed" : "completed"

  const result = await updateScheduleInDb(id, { status: newStatus })

  return { success: result.success, newStatus, error: result.error }
}

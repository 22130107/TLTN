import { supabase, isSupabaseConfigured } from "@/lib/supabase/client"
import type { Itinerary } from "@/types/profile"
import type { ItineraryRow } from "@/lib/supabase/types"

export interface CreateItineraryInput {
  userId: string
  title: string
  description?: string
  startDate?: string
  endDate?: string
  isDefault?: boolean
}

function mapRowToItinerary(row: ItineraryRow, itemsCount = 0): Itinerary {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description ?? undefined,
    startDate: row.start_date ?? undefined,
    endDate: row.end_date ?? undefined,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    itemsCount,
  }
}

// Đọc danh sách không được tự động chuyển các lịch hẹn lẻ vào tour đầu tiên.
export async function getUserItineraries(userId: string): Promise<Itinerary[]> {
  if (!userId || !isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from("itineraries")
    .select("*")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false })
  if (error) throw new Error("Không tải được danh sách lịch trình.")
  return (data || []).map(row => mapRowToItinerary(row))
}

/**
 * Tạo mới một lịch trình ẩm thực
 */
export async function createItinerary(
  input: CreateItineraryInput,
): Promise<{ success: boolean; data?: Itinerary; error?: string }> {
  if (!input.userId) {
    return { success: false, error: "Thiếu thông tin người dùng" }
  }

  const trimmedTitle = input.title?.trim()
  if (!trimmedTitle) {
    return { success: false, error: "Tên lịch trình không được để trống" }
  }

  try {
    if (input.isDefault) {
      // Hủy trạng thái mặc định của các lịch trình khác thuộc user này
      await supabase
        .from("itineraries")
        .update({ is_default: false } as never)
        .eq("user_id", input.userId)
    }

    const payload = {
      user_id: input.userId,
      title: trimmedTitle,
      description: input.description?.trim() || null,
      start_date: input.startDate || null,
      end_date: input.endDate || null,
      is_default: Boolean(input.isDefault),
    }

    const { data, error } = await supabase
      .from("itineraries")
      .insert(payload as never)
      .select("*")
      .single()

    if (error) {
      if (error.code === "PGRST205" || error.message?.includes("itineraries")) {
        return {
          success: false,
          error: "Bảng itineraries chưa được tạo trong database. Vui lòng chạy file migration SQL.",
        }
      }
      console.warn("[itineraryClientService] createItinerary warning:", error.message || error)
      return { success: false, error: error.message }
    }

    return {
      success: true,
      data: mapRowToItinerary(data as ItineraryRow, 0),
    }
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : "Lỗi khi tạo lịch trình mới",
    }
  }
}

/**
 * Cập nhật thông tin lịch trình (tên, mô tả, thời gian, trạng thái mặc định)
 */
export async function updateItinerary(
  id: string,
  input: Partial<CreateItineraryInput>,
): Promise<{ success: boolean; error?: string }> {
  if (!id) {
    return { success: false, error: "ID lịch trình không hợp lệ" }
  }

  if (input.title !== undefined && !input.title.trim()) {
    return { success: false, error: "Tên lịch trình không được để trống" }
  }

  try {
    if (input.isDefault) {
      let uid = input.userId
      if (!uid) {
        const { data: existing } = await supabase
          .from("itineraries")
          .select("user_id")
          .eq("id", id)
          .single()
        if (existing) {
          uid = (existing as { user_id: string }).user_id
        }
      }
      if (uid) {
        await supabase
          .from("itineraries")
          .update({ is_default: false } as never)
          .eq("user_id", uid)
      }
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }

    if (input.title !== undefined) updatePayload.title = input.title.trim()
    if (input.description !== undefined)
      updatePayload.description = input.description ? input.description.trim() : null
    if (input.startDate !== undefined)
      updatePayload.start_date = input.startDate || null
    if (input.endDate !== undefined)
      updatePayload.end_date = input.endDate || null
    if (input.isDefault !== undefined)
      updatePayload.is_default = input.isDefault

    const { error } = await supabase
      .from("itineraries")
      .update(updatePayload as never)
      .eq("id", id)

    if (error) {
      console.error("[itineraryClientService] updateItinerary error:", error)
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Lỗi không xác định khi cập nhật lịch trình",
    }
  }
}

/**
 * Xóa vĩnh viễn lịch trình (và xóa các chặng thuộc lịch trình này)
 */
export async function deleteItinerary(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  if (!id) {
    return { success: false, error: "ID lịch trình không hợp lệ" }
  }

  try {
    // Khóa ngoại ON DELETE CASCADE xóa các điểm cùng giao dịch với lịch trình.
    const { error } = await supabase.from("itineraries").delete().eq("id", id).select("id").single()

    if (error) {
      console.error("[itineraryClientService] deleteItinerary error:", error)
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Lỗi không xác định khi xóa lịch trình",
    }
  }
}

/**
 * Lấy thông tin một lịch trình theo ID
 */
export async function getItineraryById(id: string): Promise<Itinerary | null> {
  if (!id || !isSupabaseConfigured) return null
  try {
    const { data, error } = await supabase
      .from("itineraries")
      .select("*")
      .eq("id", id)
      .single()

    if (error || !data) return null
    return mapRowToItinerary(data as ItineraryRow)
  } catch {
    return null
  }
}

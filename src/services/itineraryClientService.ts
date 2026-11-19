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

interface ScheduleSummary {
  id: string
  itinerary_id: string | null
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

/**
 * Lấy danh sách lịch trình của người dùng từ Supabase.
 * Tự động tạo một lịch trình mặc định "Lịch trình ẩm thực chính" nếu:
 * 1. Người dùng chưa có bất kỳ lịch trình nào, HOẶC
 * 2. Có các bản ghi lịch trình cũ chưa có itinerary_id (itinerary_id IS NULL) và gán chúng vào lịch trình mặc định.
 */
export async function getUserItineraries(userId: string): Promise<Itinerary[]> {
  if (!userId || !isSupabaseConfigured) {
    return []
  }

  try {
    // 1. Lấy danh sách lịch trình đã lưu
    const { data: itinsData, error: itinError } = await supabase
      .from("itineraries")
      .select("*")
      .eq("user_id", userId)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: true })

    if (itinError) {
      console.error("[itineraryClientService] getUserItineraries error:", itinError)
      return []
    }

    let itineraries: ItineraryRow[] = (itinsData as ItineraryRow[]) || []

    // 2. Lấy danh sách các chặng lịch hẹn của user để tính itemsCount và gom nhóm các bản ghi chưa gán
    const { data: schedulesData, error: schedError } = await supabase
      .from("schedules")
      .select("id, itinerary_id")
      .eq("user_id", userId)

    if (schedError) {
      console.warn("[itineraryClientService] getUserItineraries schedules error:", schedError)
    }

    const schedules = (schedulesData as unknown as ScheduleSummary[]) || []
    const orphanedSchedules = schedules.filter((s) => !s.itinerary_id)

    // 3. Nếu người dùng chưa có bất kỳ lịch trình nào -> Tự động khởi tạo lịch trình mặc định
    if (itineraries.length === 0) {
      const { data: newDefault, error: createError } = await supabase
        .from("itineraries")
        .insert({
          user_id: userId,
          title: "Lịch trình ẩm thực chính",
          is_default: true,
        } as never)
        .select("*")
        .single()

      if (createError || !newDefault) {
        console.error(
          "[itineraryClientService] Failed to auto-provision default itinerary:",
          createError,
        )
        return []
      }

      const defaultRow = newDefault as ItineraryRow
      itineraries = [defaultRow]

      // Gán các chặng lẻ (nếu có) vào lịch trình mặc định vừa tạo
      if (orphanedSchedules.length > 0) {
        await supabase
          .from("schedules")
          .update({ itinerary_id: defaultRow.id } as never)
          .eq("user_id", userId)
          .is("itinerary_id", null)
      }

      return [mapRowToItinerary(defaultRow, schedules.length)]
    }

    // 4. Nếu người dùng đã có lịch trình nhưng còn các chặng cũ mồ côi (itinerary_id IS NULL)
    const defaultItin = itineraries.find((i) => i.is_default) || itineraries[0]
    if (orphanedSchedules.length > 0 && defaultItin) {
      await supabase
        .from("schedules")
        .update({ itinerary_id: defaultItin.id } as never)
        .eq("user_id", userId)
        .is("itinerary_id", null)
    }

    // 5. Đếm số lượng điểm đến (itemsCount) cho từng lịch trình
    const countsMap = new Map<string, number>()
    for (const s of schedules) {
      const targetId = s.itinerary_id || defaultItin?.id
      if (targetId) {
        countsMap.set(targetId, (countsMap.get(targetId) || 0) + 1)
      }
    }

    // Sắp xếp ưu tiên: lịch trình mặc định đứng đầu, sau đó theo thời gian tạo
    itineraries.sort((a, b) => {
      if (a.is_default !== b.is_default) {
        return a.is_default ? -1 : 1
      }
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    })

    return itineraries.map((row) =>
      mapRowToItinerary(row, countsMap.get(row.id) || 0),
    )
  } catch (err) {
    console.error("[itineraryClientService] Unexpected error in getUserItineraries:", err)
    return []
  }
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
      console.error("[itineraryClientService] createItinerary error:", error)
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
    // Xóa các chặng thuộc lịch trình này trước để đảm bảo sạch sẽ
    await supabase.from("schedules").delete().eq("itinerary_id", id)

    const { error } = await supabase.from("itineraries").delete().eq("id", id)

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

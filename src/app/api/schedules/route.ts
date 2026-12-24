export const dynamic = "force-dynamic"

import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { getAuthenticatedServerUser } from "@/lib/supabase/authServer"

async function validateItineraries(
  adminClient: ReturnType<typeof createAdminClient>,
  userId: string,
  requested: Array<string | null | undefined>,
) {
  const ids = [...new Set(requested.filter(id => id != null))]
  if (ids.length) {
    if (ids.some(id => typeof id !== "string" || !id.trim())) {
      return NextResponse.json({ success: false, error: "Mã lịch trình không hợp lệ" }, { status: 400 })
    }
    const { data: owned, error } = await adminClient
      .from("itineraries")
      .select("id")
      .eq("user_id", userId)
      .in("id", ids)
    if (error || owned?.length !== ids.length) {
      return NextResponse.json(
        { success: false, error: "Không thể xác nhận lịch trình. Hãy tải lại danh sách và thử lại." },
        { status: error ? 500 : 403 },
      )
    }
  }
  return null
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthenticatedServerUser(req)
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Chưa đăng nhập hoặc phiên đã hết hạn" },
        { status: 401 },
      )
    }

    const body = await req.json()
    const rawItems: Array<{
      itineraryId?: string | null
      placeId?: string
      scheduledDate?: string
      timeSlot?: string
      partySize?: number
      status?: string
      notes?: string | null
    }> = Array.isArray(body.items) ? body.items : body ? [body] : []

    if (rawItems.length === 0) {
      return NextResponse.json(
        { success: false, error: "Dữ liệu lịch hẹn không hợp lệ" },
        { status: 400 },
      )
    }

    const adminClient = createAdminClient(authUser.accessToken)
    const invalid = await validateItineraries(adminClient, authUser.id, rawItems.map(item => item.itineraryId))
    if (invalid) return invalid

    // Luôn gán user_id là authUser.id để bảo đảm an toàn dữ liệu
    const payloads = rawItems.map((item) => ({
      user_id: authUser.id,
      place_id: item.placeId,
      ...(item.itineraryId ? { itinerary_id: item.itineraryId } : {}),
      scheduled_date: item.scheduledDate || new Date().toISOString().split("T")[0],
      time_slot: item.timeSlot || "18:00 - 19:30",
      party_size: item.partySize || 2,
      status: item.status || "confirmed",
      notes: item.notes ? item.notes.trim() : null,
    }))

    const { data, error } = await adminClient
      .from("schedules")
      .insert(payloads as never)
      .select("id")

    if (error) {
      console.error("[API /api/schedules] insert error:", error)
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 },
      )
    }

    return NextResponse.json({
      success: true,
      count: data ? data.length : payloads.length,
      ids: data ? data.map((d: any) => d.id) : [],
    })
  } catch (err: unknown) {
    console.error("[API /api/schedules] unexpected error:", err)
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error ? err.message : "Lỗi máy chủ khi lưu lịch hẹn",
      },
      { status: 500 },
    )
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const authUser = await getAuthenticatedServerUser(req)
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Chưa đăng nhập hoặc phiên đã hết hạn" },
        { status: 401 },
      )
    }

    const body = await req.json()
    const { id, placeId, scheduledDate, timeSlot, partySize, status, notes } = body
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Thiếu ID lịch hẹn cần sửa" },
        { status: 400 },
      )
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }
    if (placeId) updatePayload.place_id = placeId
    if (scheduledDate) updatePayload.scheduled_date = scheduledDate
    if (timeSlot) updatePayload.time_slot = timeSlot
    if (typeof partySize === "number") updatePayload.party_size = partySize
    if (status) updatePayload.status = status
    if (notes !== undefined) updatePayload.notes = notes ? String(notes).trim() : null

    const adminClient = createAdminClient(authUser.accessToken)
    if (body.itineraryId !== undefined) {
      const invalid = await validateItineraries(adminClient, authUser.id, [body.itineraryId])
      if (invalid) return invalid
      updatePayload.itinerary_id = body.itineraryId
    }
    const { error } = await adminClient
      .from("schedules")
      .update(updatePayload as never)
      .eq("id", id)
      .eq("user_id", authUser.id)
      .select("id")
      .single()

    if (error) {
      console.error("[API /api/schedules] PATCH error:", error)
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 },
      )
    }

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    console.error("[API /api/schedules] PATCH unexpected error:", err)
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error ? err.message : "Lỗi máy chủ khi cập nhật lịch hẹn",
      },
      { status: 500 },
    )
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const authUser = await getAuthenticatedServerUser(req)
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Chưa đăng nhập hoặc phiên đã hết hạn" },
        { status: 401 },
      )
    }

    const id = req.nextUrl.searchParams.get("id")
    const action = req.nextUrl.searchParams.get("action")
    const adminClient = createAdminClient(authUser.accessToken)

    if (action === "clear_all") {
      const { error } = await adminClient
        .from("schedules")
        .delete()
        .eq("user_id", authUser.id)

      if (error) {
        console.error("[API /api/schedules] DELETE clear_all error:", error)
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 500 },
        )
      }

      return NextResponse.json({
        success: true,
        message: "Đã xóa toàn bộ lịch trình thành công",
      })
    }

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Thiếu mã lịch hẹn cần xóa" },
        { status: 400 },
      )
    }

    const { error } = await adminClient
      .from("schedules")
      .delete()
      .eq("id", id)
      .eq("user_id", authUser.id)

    if (error) {
      console.error("[API /api/schedules] DELETE error:", error)
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 },
      )
    }

    return NextResponse.json({
      success: true,
      message: "Đã xóa điểm hẹn thành công",
    })
  } catch (err: unknown) {
    console.error("[API /api/schedules] DELETE unexpected error:", err)
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error ? err.message : "Lỗi máy chủ khi xóa lịch hẹn",
      },
      { status: 500 },
    )
  }
}

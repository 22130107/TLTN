import { createHash } from "node:crypto"
import { getAuthenticatedServerUser } from "@/lib/supabase/authServer"
import { createAdminClient } from "@/lib/supabase/server"

function fail(error: string, status = 400) {
  return Response.json({ error }, { status })
}

async function writeReview(request: Request) {
  const user = await getAuthenticatedServerUser(request)
  if (!user) return fail("Vui lòng đăng nhập lại để đánh giá.", 401)
  const body = await request.json().catch(() => null)
  const placeId = typeof body?.placeId === "string" ? body.placeId.trim() : ""
  if (!placeId || placeId.length > 256) return fail("Địa điểm không hợp lệ.")
  const { id, rating } = body
  const comment = typeof body.comment === "string" ? body.comment.trim() : ""
  if (request.method !== "POST" && (typeof id !== "string" || !id)) {
    return fail("Thiếu mã đánh giá.")
  }
  if (request.method !== "DELETE") {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail("Hãy chọn từ 1 đến 5 sao.")
    if (!comment || comment.length > 1000) return fail("Nhận xét cần có từ 1 đến 1.000 ký tự.")
  }

  const db = createAdminClient(user.accessToken)
  const reviews = db.from("reviews")
  try {
    if (request.method === "POST") {
      const [profile, existing] = await Promise.all([
        db.from("profiles").select("display_name,avatar_url").eq("id", user.id).maybeSingle(),
        reviews.select("id").eq("place_id", placeId).eq("user_id", user.id).limit(1),
      ])
      if (existing.error) throw existing.error
      if (existing.data?.length) return fail("Bạn đã đánh giá quán này. Hãy tải lại để chỉnh sửa.", 409)
      // Use the existing UUID primary key to arbitrate concurrent submissions from two tabs.
      const reviewId = createHash("sha256").update(JSON.stringify([user.id, placeId])).digest("hex").slice(0, 32)
      const { data, error } = await reviews.insert({
        id: reviewId,
        place_id: placeId,
        user_id: user.id,
        author_name: profile.data?.display_name?.trim() || "Thành viên HYUN",
        author_avatar: profile.data?.avatar_url || null,
        rating, comment,
      }).select().single()
      if (error?.code === "23505") return fail("Đã có đánh giá của bạn. Hãy tải lại để chỉnh sửa.", 409)
      if (error?.code === "23503") return fail("Địa điểm chưa có trong hệ thống.", 404)
      if (error) throw error
      return Response.json({ review: data }, { status: 201 })
    }

    const mutation = request.method === "DELETE" ? reviews.delete() : reviews.update({ rating, comment })
    const { data, error } = await mutation.eq("id", id).eq("place_id", placeId)
      .eq("user_id", user.id).select().maybeSingle()
    if (error) throw error
    if (!data) return fail("Không tìm thấy đánh giá của bạn.", 404)
    return Response.json({ review: data })
  } catch {
    return fail("Không thể cập nhật đánh giá. Vui lòng thử lại.", 503)
  }
}

export { writeReview as POST, writeReview as PATCH, writeReview as DELETE }

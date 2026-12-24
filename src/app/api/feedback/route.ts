import { check, endpoint, field, verify } from "@/lib/admin/server"

export const GET = endpoint(async (db, actor) => {
  const result = await db
    .from("feedback")
    .select("*")
    .eq("user_id", actor.id)
    .order("created_at", { ascending: false })
  verify(result.error)
  return { items: result.data }
}, false)

export const POST = endpoint(async (db, actor, _url, _method, body) => {
  const subject = field(body.subject, "Tiêu đề", 150, true)
  const message = field(body.message, "Nội dung", 2000, true)
  const schedule_id = field(body.schedule_id, "Lịch hẹn", 256) || null
  if (schedule_id) {
    const match = await db
      .from("schedules")
      .select("id")
      .eq("id", schedule_id)
      .eq("user_id", actor.id)
      .maybeSingle()
    verify(match.error)
    check(match.data, "Không tìm thấy lịch hẹn của bạn.", 403)
  }
  const result = await db
    .from("feedback")
    .insert({ subject, message, schedule_id, user_id: actor.id })
    .select()
    .single()
  verify(result.error)
  return { item: result.data }
}, false)

import { check, isOwner, missingTable, roleOf, verify, type DB } from "./server"
import { PAGE_SIZE, type Schedule } from "./model"
import { readPlacePages } from "@/services/placePages"

const scheduleFields = "*, places(name), itineraries(title)"
const latest = { ascending: false }
const day = (date: string | number) =>
  new Date(new Date(date).getTime() + 7 * 3600000).toISOString().slice(0, 10)

async function overview(db: DB) {
  const today = Date.now()
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: day(today - (6 - i) * 86400000),
    schedules: 0,
    reviews: 0,
  }))
  const since = days[0].date + "T00:00:00+07:00"
  const tables = [
    "places",
    "categories",
    "schedules",
    "itineraries",
    "reviews",
    "feedback",
  ] as const
  const [counts, accounts, recent, pending, events] = await Promise.all([
    Promise.all(
      tables.map(async (table) => {
        const { count, error } = await db
          .from(table)
          .select("id", { count: "exact", head: true })
        if (table === "feedback" && missingTable(error)) return [table, null]
        verify(error)
        return [table, count]
      }),
    ),
    db.auth.admin.listUsers({ page: 1, perPage: 1 }),
    db
      .from("schedules")
      .select(scheduleFields)
      .order("created_at", latest)
      .limit(5),
    db
      .from("feedback")
      .select("id", { count: "exact", head: true })
      .neq("status", "resolved"),
    Promise.all(
      (["schedules", "reviews"] as const).map(async (key) => {
        const rows = await readPlacePages((from, to) =>
          db.from(key)
            .select("created_at", { count: "exact" })
            .gte("created_at", since)
            .order("id")
            .range(from, to),
        )
        return { key, rows }
      }),
    ),
  ])
  check(!accounts.error, "Không tải được thống kê tài khoản.", 503)
  verify(recent.error)
  if (!missingTable(pending.error)) verify(pending.error)
  for (const { key, rows } of events) {
    for (const row of rows) {
      const entry = days.find((d) => d.date === day(row.created_at))
      if (entry) entry[key]++
    }
  }
  return {
    counts: { ...Object.fromEntries(counts), users: accounts.data.total },
    days,
    recent: recent.data as Schedule[],
    pending: pending.count,
  }
}

async function users(db: DB, offset: number, q: string, filter: string) {
  const rows = []
  // Auth provides pagination but no email filter. Only send the selected page and public account fields.
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({
      page,
      perPage: 200,
    })
    check(!error, "Không tải được người dùng.", 503)
    for (const u of data.users) {
      const role = roleOf(u.id, u.app_metadata?.hyun_role)
      const name = String(
        u.user_metadata?.display_name || u.user_metadata?.full_name || "",
      )
      if (filter && role !== filter) continue
      if (
        q &&
        ![u.email, name, u.id].join(" ").toLowerCase().includes(q.toLowerCase())
      )
        continue
      rows.push({
        id: u.id,
        email: u.email || "",
        name,
        role,
        created_at: u.created_at,
        locked: isOwner(u.id),
      })
    }
    if (!data.nextPage || !data.users.length) break
  }
  return { items: rows.slice(offset, offset + PAGE_SIZE), total: rows.length }
}

export async function query(db: DB, url: URL) {
  const params = url.searchParams
  const area = params.get("area")
  const page = Number(params.get("page") || 1)
  check(
    Number.isInteger(page) && page > 0 && page <= 100000,
    "Trang không hợp lệ.",
  )
  const from = (page - 1) * PAGE_SIZE,
    to = from + PAGE_SIZE - 1
  const q = (params.get("q") || "").trim().slice(0, 100)
  const filter = params.get("filter") || ""
  if (area === "overview") return overview(db)
  if (area === "users") return users(db, from, q, filter)
  const pattern = "%" + q.replace(/[\\%_]/g, (letter) => "\\" + letter) + "%"
  const count = { count: "exact" as const }
  const options = async () =>
    readPlacePages((first, last) =>
      db.from("categories")
        .select("id,name", count)
        .order("display_order")
        .order("id")
        .range(first, last),
    )

  if (area === "places") {
    let list = db
      .from("places")
      .select(
        "id,name,address,district,city,category_id,image,hours,phone,price_range,badge,story,tags,latitude,longitude,is_featured",
        count,
      )
    if (q) list = list.ilike("name", pattern)
    if (filter) list = list.eq("category_id", filter)
    const [result, categories] = await Promise.all([
      list.order("updated_at", latest).order("id").range(from, to),
      options(),
    ])
    verify(result.error)
    return { items: result.data, total: result.count, categories }
  }
  if (area === "categories") {
    let list = db.from("categories").select("*", count)
    if (q) list = list.ilike("name", pattern)
    const result = await list.order("display_order").order("id").range(from, to)
    verify(result.error)
    const items = await Promise.all(
      (result.data || []).map(async (row) => {
        const result = await db
          .from("places")
          .select("id", { count: "exact", head: true })
          .eq("category_id", row.id)
        verify(result.error)
        return { ...row, places_count: result.count }
      }),
    )
    return { items, total: result.count }
  }
  if (area === "reviews") {
    let list = db.from("reviews").select("*, places(name)", count)
    if (q) list = list.ilike("comment", pattern)
    if (filter) list = list.eq("rating", Number(filter))
    const result = await list
      .order("created_at", latest)
      .order("id")
      .range(from, to)
    verify(result.error)
    const rows = result.data || []
    const replies = rows.length
      ? await db
          .from("review_replies")
          .select("review_id,reply")
          .in(
            "review_id",
            rows.map((r) => r.id),
          )
      : null
    if (replies && !missingTable(replies.error)) verify(replies.error)
    return {
      items: rows.map((row) => ({
        ...row,
        reply: replies?.data?.find((r) => r.review_id === row.id)?.reply || "",
      })),
      total: result.count,
      repliesUnavailable: missingTable(replies?.error || null),
    }
  }
  if (area === "feedback") {
    let list = db.from("feedback").select("*", count)
    if (q) list = list.ilike("subject", pattern)
    if (filter)
      list = list.eq("status", filter as "open" | "processing" | "resolved")
    const result = await list
      .order("created_at", latest)
      .order("id")
      .range(from, to)
    verify(result.error)
    return { items: result.data, total: result.count }
  }
  if (area === "itineraries") {
    let list = db.from("itineraries").select("*, schedules(id)", count)
    if (q) list = list.ilike("title", pattern)
    const result = await list
      .order("created_at", latest)
      .order("id")
      .range(from, to)
    verify(result.error)
    return { items: result.data, total: result.count }
  }
  check(area === "schedules", "Không tìm thấy mục quản lý.", 404)
  let list = db.from("schedules").select(scheduleFields, count)
  if (filter) list = list.eq("status", filter as Schedule["status"])
  if (q) list = list.ilike("id", pattern)
  if (params.get("tour")) list = list.eq("itinerary_id", params.get("tour")!)
  const result = await list
    .order("scheduled_date", latest)
    .order("time_slot")
    .order("id")
    .range(from, to)
  verify(result.error)
  return { items: result.data, total: result.count }
}

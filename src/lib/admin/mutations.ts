import { revalidatePath } from "next/cache"
import {
  check,
  field,
  isOwner,
  Problem,
  verify,
  type Actor,
  type DB,
} from "./server"
import { roles, type Schedule } from "./model"

function coordinate(input: unknown, max: number) {
  if (input == null || input === "") return null
  check(
    (typeof input === "string" || typeof input === "number") &&
      String(input).trim() &&
      Number.isFinite(Number(input)) &&
      Math.abs(Number(input)) <= max,
    "Tọa độ không hợp lệ.",
  )
  return Number(input)
}

function imageUrl(input: unknown) {
  const src = field(input, "Ảnh", 2048) || "/img/card-sakura.png"
  if (/^\/img\/[\w./-]+$/.test(src) && !src.includes("..")) return src
  const allowed = [
    "r2.dev",
    "susercontent.com",
    "foody.vn",
    "googleusercontent.com",
    "supabase.co",
  ]
  const url = URL.canParse(src) ? new URL(src) : null
  check(
    url &&
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      (url.hostname === "images.unsplash.com" ||
        allowed.some((h) => url.hostname.endsWith("." + h))),
    "Hãy dùng đường dẫn /img/ hoặc ảnh HTTPS từ nguồn HYUN hỗ trợ.",
  )
  return url.href
}

function date(input: unknown) {
  const value = field(input, "Ngày hẹn", 10, true)
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    "Ngày hẹn không hợp lệ.",
  )
  return value
}

type Mutation = PromiseLike<{ error: { code?: string } | null; data: unknown }>
async function changed(operation: Mutation) {
  const result = await operation
  verify(result.error)
  check(result.data, "Không tìm thấy dữ liệu. Vui lòng làm mới.", 404)
}

async function remove(db: DB, area: string, id: string) {
  if (area === "places") {
    const refs = await Promise.all([
      db.from("reviews").select("id").eq("place_id", id).limit(1),
      db.from("schedules").select("id").eq("place_id", id).limit(1),
      db.from("favorites").select("id").eq("place_id", id).limit(1),
      db.from("articles").select("id").eq("related_place_id", id).limit(1),
    ])
    for (const ref of refs) {
      verify(ref.error)
      check(
        !ref.data?.length,
        "Quán đã có lịch hẹn, lượt lưu, bài viết hoặc đánh giá. Không thể xóa.",
        409,
      )
    }
    await changed(
      db.from("places").delete().eq("id", id).select("id").maybeSingle(),
    )
  } else if (area === "categories") {
    const used = await db
      .from("places")
      .select("id")
      .eq("category_id", id)
      .limit(1)
    verify(used.error)
    check(
      !used.data?.length,
      "Hãy chuyển các địa điểm sang danh mục khác trước khi xóa.",
      409,
    )
    await changed(
      db.from("categories").delete().eq("id", id).select("id").maybeSingle(),
    )
  } else if (area === "reviews") {
    await changed(
      db.from("reviews").delete().eq("id", id).select("id").maybeSingle(),
    )
  } else {
    throw new Problem("Không hỗ trợ xóa mục này.", 405)
  }
}

export async function mutate(
  db: DB,
  actor: Actor,
  url: URL,
  method: string,
  data: Record<string, unknown>,
) {
  const area = url.searchParams.get("area") || ""
  const create = method === "POST"
  const id = create
    ? crypto.randomUUID()
    : field(data.id, "Mã bản ghi", 256, true)
  const updated_at = new Date().toISOString()
  if (method === "DELETE") {
    await remove(db, area, id)
  } else if (area === "places") {
    const latitude = coordinate(data.latitude, 90),
      longitude = coordinate(data.longitude, 180)
    check(
      (latitude === null) === (longitude === null),
      "Cần nhập cả kinh độ và vĩ độ.",
    )
    const category_id = field(data.category_id, "Danh mục", 150, true)
    const category = await db
      .from("categories")
      .select("id")
      .eq("id", category_id)
      .maybeSingle()
    verify(category.error)
    check(category.data, "Danh mục không còn tồn tại.", 409)
    const row = {
      name: field(data.name, "Tên địa điểm", 200, true),
      address: field(data.address, "Địa chỉ", 500, true),
      district: field(data.district, "Quận hoặc huyện", 120, true),
      city: field(data.city, "Tỉnh hoặc thành phố", 120, true),
      category_id,
      image: imageUrl(data.image),
      hours: field(data.hours, "Giờ mở cửa", 180) || null,
      price_range: field(data.price_range, "Mức giá", 100) || null,
      phone: field(data.phone, "Điện thoại", 40) || null,
      badge: field(data.badge, "Nhãn", 100),
      story: field(data.story, "Mô tả", 5000),
      tags: [
        ...new Set(
          field(data.tags, "Từ khóa", 1000)
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ],
      latitude,
      longitude,
      updated_at,
      ...(actor.role === "admin"
        ? { is_featured: data.is_featured === true }
        : {}),
    }
    await changed(
      create
        ? db
            .from("places")
            .insert({ ...row, id })
            .select("id")
            .maybeSingle()
        : db.from("places").update(row).eq("id", id).select("id").maybeSingle(),
    )
  } else if (area === "categories") {
    const display_order = Number(data.display_order)
    check(
      Number.isInteger(display_order) &&
        display_order >= 0 &&
        display_order <= 99999,
      "Thứ tự không hợp lệ.",
    )
    const row = {
      name: field(data.name, "Tên danh mục", 100, true),
      icon: field(data.icon, "Biểu tượng", 20),
      description: field(data.description, "Mô tả", 1000),
      display_order,
    }
    await changed(
      create
        ? db
            .from("categories")
            .insert({ ...row, id })
            .select("id")
            .maybeSingle()
        : db
            .from("categories")
            .update(row)
            .eq("id", id)
            .select("id")
            .maybeSingle(),
    )
  } else if (method !== "PATCH") {
    throw new Problem("Thao tác không được hỗ trợ.", 405)
  } else if (area === "users") {
    const role = field(data.role, "Vai trò", 30, true)
    check(Object.hasOwn(roles, role), "Vai trò không hợp lệ.")
    check(
      id !== actor.id && !isOwner(id),
      "Không thể đổi vai trò tài khoản này.",
      403,
    )
    check(
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id),
      "Mã tài khoản không hợp lệ.",
    )
    check(id === id.toLowerCase(), "Mã tài khoản không hợp lệ.")
    const result = await db.auth.admin.updateUserById(id, {
      app_metadata: { hyun_role: role },
    })
    verify(result.error)
  } else if (area === "schedules") {
    const status = field(data.status, "Trạng thái", 20, true)
    check(
      ["confirmed", "pending", "completed", "cancelled"].includes(status),
      "Trạng thái không hợp lệ.",
    )
    const time_slot = field(data.time_slot, "Giờ hẹn", 45, true)
    check(
      /^(?:[01]?\d|2[0-3]):[0-5]\d(?:\s*[-–]\s*(?:[01]?\d|2[0-3]):[0-5]\d(?: \(\+1 ngày\))?)?$/.test(
        time_slot,
      ),
      "Giờ hẹn cần có dạng 18:00 - 19:30.",
    )
    const party_size = Number(data.party_size)
    check(
      Number.isInteger(party_size) && party_size >= 1 && party_size <= 500,
      "Số khách không hợp lệ.",
    )
    await changed(
      db
        .from("schedules")
        .update({
          scheduled_date: date(data.scheduled_date),
          time_slot,
          party_size,
          status: status as Schedule["status"],
          updated_at,
        })
        .eq("id", id)
        .select("id")
        .maybeSingle(),
    )
  } else if (area === "itineraries") {
    const title = field(data.title, "Tên lịch trình", 200, true)
    const description = field(data.description, "Mô tả", 2000)
    await changed(
      db
        .from("itineraries")
        .update({ title, description, updated_at })
        .eq("id", id)
        .select("id")
        .maybeSingle(),
    )
  } else if (area === "reviews") {
    const reply = field(data.reply, "Trả lời", 2000)
    const result = reply
      ? await db
          .from("review_replies")
          .upsert({ review_id: id, reply, updated_at })
      : await db.from("review_replies").delete().eq("review_id", id)
    verify(result.error)
  } else if (area === "feedback") {
    const status = data.status
    check(
      status === "open" || status === "processing" || status === "resolved",
      "Trạng thái không hợp lệ.",
    )
    const reply = field(data.reply, "Trả lời", 2000)
    check(
      status !== "resolved" || reply,
      "Vui lòng trả lời trước khi đánh dấu đã giải quyết.",
    )
    await changed(
      db
        .from("feedback")
        .update({ status, reply: reply || null, updated_at })
        .eq("id", id)
        .select("id")
        .maybeSingle(),
    )
  } else throw new Problem("Thao tác không được hỗ trợ.", 405)
  if (["places", "categories", "reviews"].includes(area)) {
    for (const path of ["/", "/places", "/schedule"]) revalidatePath(path)
    revalidatePath("/places/[id]", "page")
  }
  return { success: true }
}

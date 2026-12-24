import test from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { buildSync } from "esbuild"

const require = createRequire(import.meta.url)
const me = "11111111-1111-1111-1111-111111111111"
const other = "22222222-2222-2222-2222-222222222222"
const owner = "33333333-3333-3333-3333-333333333333"
const auth = {
  admin: { id: me, app_metadata: { hyun_role: "admin" } },
  staff: { id: me, app_metadata: { hyun_role: "contributor" } },
  normal: { id: me, user_metadata: { hyun_role: "admin" } },
  owner: { id: owner },
}

function fixture(name = "admin") {
  const writes = []
  const tables = {
    categories: [{ id: "c", name: "Cà phê" }],
    schedules: [{ id: "s", user_id: other }],
    places: [{ id: "p", category_id: "c" }],
  }
  const db = {
    auth: {
      admin: {
        updateUserById(id, data) {
          writes.push({ id, data })
          return { error: null }
        },
      },
    },
    from(table) {
      const filters = []
      let action = "select",
        payload
      const builder = {
        eq(k, v) {
          filters.push([k, v])
          return this
        },
        insert(v) {
          action = "insert"
          payload = v
          return this
        },
        update(v) {
          action = "update"
          payload = v
          return this
        },
        upsert(v) {
          action = "upsert"
          payload = v
          return this
        },
        delete() {
          action = "delete"
          return this
        },
        select() {
          return this
        },
        limit() {
          return this
        },
        order() {
          return this
        },
        maybeSingle() {
          return this.run(true)
        },
        single() {
          return this.run(true)
        },
        then(resolve) {
          resolve(this.run(false))
        },
        run(single) {
          if (action !== "select") {
            writes.push({ table, action, payload, filters })
            return { data: { id: "saved", ...payload }, error: null }
          }
          const data = (tables[table] || []).filter((row) =>
            filters.every(([k, v]) => row[k] === v),
          )
          return { data: single ? data[0] : data, error: null }
        },
      }
      return builder
    },
  }
  const server = {
    createAdminClient: () => db,
    isSupabaseConfigured: true,
    createServerClient: () => ({
      auth: { getUser: async (token) => ({ data: { user: auth[token] } }) },
    }),
  }
  const source = buildSync({
    entryPoints: ["src/app/api/" + name + "/route.ts"],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    external: ["@/lib/supabase/server", "next/cache"],
    define: {
      "process.env.HYUN_ADMIN_USER_IDS": JSON.stringify(owner),
      "process.env.SUPABASE_SERVICE_ROLE_KEY": JSON.stringify("fixture"),
    },
  }).outputFiles[0].text
  const mod = { exports: {} }
  new Function("module", "exports", "require", source)(
    mod,
    mod.exports,
    (id) =>
      id === "next/cache"
        ? { revalidatePath() {} }
        : id === "@/lib/supabase/server"
          ? server
          : require(id),
  )
  const send = (token, method, area, data = {}) =>
    mod.exports[method](
      new Request("http://localhost/api/" + name + "?area=" + area, {
        method,
        headers: { Authorization: "Bearer " + token },
        body: method === "GET" ? undefined : JSON.stringify(data),
      }),
    )
  return { writes, tables, send }
}

test("khóa API trước khách và người tự khai quyền trong user_metadata", async () => {
  const { send, writes } = fixture()
  assert.equal((await send("unknown", "GET", "overview")).status, 401)
  for (const area of [
    "users",
    "places",
    "categories",
    "feedback",
    "schedules",
    "itineraries",
    "reviews",
    "overview",
  ]) {
    assert.equal((await send("normal", "GET", area)).status, 403)
    assert.equal(
      (await send("normal", "PATCH", area, { role: "admin" })).status,
      403,
    )
  }
  const access = await send("owner", "GET", "access")
  assert.equal((await access.json()).role, "admin")
  assert.match(access.headers.get("cache-control"), /no-store/)
  assert.equal(writes.length, 0)
})

test("người đóng góp chỉ được thêm và sửa danh mục, quán; không được tự đánh dấu nổi bật", async () => {
  const { send, writes } = fixture()
  assert.equal((await send("staff", "GET", "users")).status, 403)
  assert.equal(
    (await send("staff", "DELETE", "places", { id: "p" })).status,
    403,
  )
  assert.equal(
    (await send("staff", "PATCH", "feedback", { id: "f" })).status,
    403,
  )
  const body = {
    name: "Quán Kem",
    address: "A",
    district: "Quận 1",
    city: "HCM",
    category_id: "c",
    is_featured: true,
    rating: 5,
  }
  assert.equal(
    (await send("staff", "POST", "places", { ...body, latitude: 99 })).status,
    400,
  )
  assert.equal(
    (
      await send("staff", "POST", "places", {
        ...body,
        image: "javascript:invalid",
      })
    ).status,
    400,
  )
  assert.equal((await send("staff", "POST", "places", body)).status, 200)
  assert.equal(writes[0].payload.is_featured, undefined)
  assert.equal(writes[0].payload.rating, undefined)
  assert.equal(
    (
      await send("staff", "PATCH", "categories", {
        id: "c",
        name: "Mới",
        display_order: 3,
      })
    ).status,
    200,
  )
})

test("admin không thể đổi quyền của chính mình, tài khoản gốc hay thêm vai trò ngoài danh sách", async () => {
  const { send, writes } = fixture()
  for (const id of [owner, me])
    assert.equal(
      (await send("admin", "PATCH", "users", { id, role: "user" })).status,
      403,
    )
  assert.equal(
    (await send("admin", "PATCH", "users", { id: other, role: "root" })).status,
    400,
  )
  assert.equal(
    (
      await send("admin", "PATCH", "users", {
        id: other,
        role: "contributor",
        email: "bad",
      })
    ).status,
    200,
  )
  assert.deepEqual(writes, [
    { id: other, data: { app_metadata: { hyun_role: "contributor" } } },
  ])
})

test("không xóa danh mục hay quán khi còn dữ liệu phụ thuộc", async () => {
  const { send, writes, tables } = fixture()
  assert.equal(
    (await send("admin", "DELETE", "categories", { id: "c" })).status,
    409,
  )
  tables.favorites = [{ place_id: "p" }]
  assert.equal(
    (await send("admin", "DELETE", "places", { id: "p" })).status,
    409,
  )
  assert.equal(writes.length, 0)
  tables.favorites = []
  assert.equal(
    (await send("admin", "DELETE", "places", { id: "p" })).status,
    200,
  )
  assert.deepEqual(writes[0].filters, [["id", "p"]])
})

test("lịch hẹn kiểm tra ngày, trạng thái và không đổi chủ sở hữu", async () => {
  const { send, writes } = fixture()
  const data = {
    id: "s",
    status: "confirmed",
    party_size: 2,
    scheduled_date: "2026-12-31",
    time_slot: "23:00 - 00:30 (+1 ngày)",
    user_id: me,
  }
  assert.equal(
    (
      await send("admin", "PATCH", "schedules", {
        ...data,
        scheduled_date: "2026-02-31",
      })
    ).status,
    400,
  )
  assert.equal(
    (await send("admin", "PATCH", "schedules", { ...data, status: "unknown" }))
      .status,
    400,
  )
  assert.equal((await send("admin", "PATCH", "schedules", data)).status, 200)
  assert.equal(writes[0].payload.user_id, undefined)
  assert.equal(
    (
      await send("admin", "PATCH", "itineraries", {
        id: "t",
        title: "Hẹn cuối tuần",
      })
    ).status,
    200,
  )
})

test("người dùng chỉ gửi và đọc góp ý của mình, không được tự điền phản hồi quản trị", async () => {
  const { send, writes, tables } = fixture("feedback")
  const data = {
    subject: "Lịch",
    message: "Đổi giờ",
    user_id: other,
    status: "resolved",
    reply: "fake",
  }
  assert.equal(
    (await send("normal", "POST", "", { ...data, schedule_id: "s" })).status,
    403,
  )
  assert.equal((await send("normal", "POST", "", data)).status, 200)
  assert.deepEqual(writes[0].payload, {
    subject: "Lịch",
    message: "Đổi giờ",
    user_id: me,
    schedule_id: null,
  })
  tables.feedback = [{ user_id: me }, { user_id: other }]
  assert.deepEqual((await (await send("normal", "GET", "")).json()).items, [
    { user_id: me },
  ])
})

test("trả lời công khai và xử lý góp ý riêng đi đúng bảng", async () => {
  const { send, writes } = fixture()
  assert.equal(
    (await send("admin", "PATCH", "reviews", { id: "r", reply: "Cảm ơn bạn" }))
      .status,
    200,
  )
  assert.equal(writes[0].table, "review_replies")
  assert.equal(
    (await send("admin", "PATCH", "feedback", { id: "f", status: "resolved" }))
      .status,
    400,
  )
  assert.equal(
    (
      await send("admin", "PATCH", "feedback", {
        id: "f",
        status: "resolved",
        reply: "Đã xử lý",
      })
    ).status,
    200,
  )
  assert.equal(writes[1].table, "feedback")
})

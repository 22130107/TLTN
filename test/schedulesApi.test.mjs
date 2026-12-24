import test from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"

// Thay lớp truy cập dữ liệu bằng bộ nhớ, giữ nguyên handler Next.js.
const fixtures = {
  "next/server": "export { NextRequest, NextResponse } from 'next/server.js'",
  "@/lib/supabase/authServer": "export const getAuthenticatedServerUser = async () => ({ id: 'me', accessToken: 'test' })",
  "@/lib/supabase/server": "export const createAdminClient = () => globalThis.testDb",
}
registerHooks({
  resolve(name, context, next) {
    if (Object.hasOwn(fixtures, name)) {
      if (name === "next/server") return next("next/server.js", context)
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(fixtures[name]) }
    }
    return next(name, context)
  },
})
const { POST, PATCH } = await import("../src/app/api/schedules/route.ts")

function mockDb() {
  const rows = []
  globalThis.testDb = {
    from(table) {
      if (table === "itineraries") {
        return { select: () => ({ eq: (key, value) => {
          assert.deepEqual([key, value], ["user_id", "me"])
          return { in: (_, ids) => ({data: ids.filter(id => id === "mine").map(id => ({ id }))}) }
        } }) }
      }
      assert.equal(table, "schedules")
      return {
        insert(items) {
          rows.push(...items)
          return { select: () => ({ data: items.map((_, id) => ({ id })) }) }
        },
        update(item) {
          rows.push(item)
          return { eq() { return this }, select() { return this }, single: () => ({ error: null }) }
        },
      }
    },
  }
  return rows
}
const req = body => ({ json: async () => body })

test("lưu đúng lịch trình cho từng điểm, lấy người dùng từ phiên đăng nhập", async () => {
  const rows = mockDb()
  const items = ["a", "b"].map(placeId => ({ placeId, userId: "other", itineraryId: "mine" }))
  const result = await POST(req({ items }))
  assert.equal(result.status, 200)
  assert.deepEqual(rows.map(r => [r.user_id, r.itinerary_id, r.place_id]), [
    ["me", "mine", "a"], ["me", "mine", "b"],
  ])
})

test("từ chối cả nhóm nếu một điểm thuộc lịch trình của tài khoản khác", async () => {
  const rows = mockDb()
  const result = await POST(req({items: [{ itineraryId: "mine" }, { itineraryId: "other" }]}))
  assert.equal(result.status, 403)
  assert.equal((await PATCH(req({id: "a", itineraryId: "other"}))).status, 403)
  assert.deepEqual(rows, [])
})

test("chuyển lịch hẹn lẻ vào tour và tách trở lại", async () => {
  const rows = mockDb()
  assert.equal((await POST(req({placeId: "a"}))).status, 200)
  assert.equal((await PATCH(req({id: "a", itineraryId: "mine"}))).status, 200)
  assert.equal((await PATCH(req({id: "a", itineraryId: null}))).status, 200)
  assert.deepEqual(rows.map(r => r.itinerary_id), [undefined, "mine", null])
})

import test from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"

const fixtures = {
  "@/lib/supabase/authServer": "export const getAuthenticatedServerUser = async req => req.actor && ({id:req.actor, accessToken:'test'})",
  "@/lib/supabase/server": "export const createAdminClient = () => globalThis.reviewDb",
}
registerHooks({
  resolve(name, context, next) {
    if (Object.hasOwn(fixtures, name)) {
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(fixtures[name]) }
    }
    return next(name, context)
  },
})
const { POST, PATCH, DELETE } = await import("../src/app/api/reviews/route.ts")

function setup() {
  const rows = []
  globalThis.reviewDb = {
    from(table) {
      if (table === "profiles") {
        return { select() {return this}, eq() {return this}, maybeSingle: () => ({data:{display_name:"An"}}) }
      }
      assert.equal(table, "reviews")
      let filters = {}, operation, change
      const matches = () => rows.filter(r => Object.entries(filters).every(([k,v]) => r[k] === v))
      return {
        select() {return this},
        eq(key, value) {filters[key] = value; return this},
        limit(n) {return {data:matches().slice(0,n)}},
        insert(row) {
          if (rows.some(r => r.id === row.id)) {
            return { select: () => ({ single: () => ({error:{code:"23505"}}) }) }
          }
          const data = {...row}
          rows.push(data)
          return {select: () => ({single: () => ({data})})}
        },
        update(patch) {change = patch; return this},
        delete() {operation = "delete"; return this},
        maybeSingle() {
          const data = matches()[0]
          if (data && operation === "delete") rows.splice(rows.indexOf(data), 1)
          else if (data) Object.assign(data, change)
          return { data }
        },
      }
    },
  }
  return rows
}

const request = (body, actor = "me") => ({
  actor, method: body.method || "POST",
  json: async () => ({placeId:"a", rating:5, comment:"  Ngon  ", ...body}),
})

test("đánh giá yêu cầu đăng nhập, 1–5 sao và nhận xét hợp lệ", async () => {
  const rows = setup()
  assert.equal((await POST(request({}, null))).status, 401)
  for (const patch of [{rating:0},{rating:6},{rating:1.2},{comment:" "},{comment:"x".repeat(1001)}]) {
    assert.equal((await POST(request(patch))).status, 400)
  }
  assert.deepEqual(rows, [])
})

test("hai tab gửi đồng thời chỉ lưu một đánh giá cho cùng tài khoản và quán", async () => {
  const rows = setup()
  const responses = await Promise.all([POST(request({})), POST(request({}))])
  assert.deepEqual(responses.map(r => r.status).sort(), [201,409])
  assert.equal(rows.length, 1)
  assert.equal((await POST(request({}, "another"))).status, 201)
  assert.equal((await POST(request({placeId:"b"}))).status, 201)
  assert.equal(rows.length, 3)
})

test("tạo, sửa, xóa đánh giá theo đúng tài khoản và địa điểm", async () => {
  const rows = setup()
  assert.equal((await POST(request({user_id:"other", author_name:"B"}))).status, 201)
  assert.equal(rows[0].author_name, "An")
  assert.equal(rows[0].user_id, "me")
  assert.equal(rows[0].comment, "Ngon")
  assert.equal((await POST(request({}))).status, 409)
  for (const [method, handler] of Object.entries({ PATCH, DELETE })) {
    const data = {method, id:rows[0].id, rating:2}
    assert.equal((await handler(request(data,"other"))).status, 404)
    assert.equal((await handler(request({...data, placeId:"b"}))).status, 404)
  }
  assert.equal(rows[0].rating, 5)
  assert.equal((await PATCH(request({method:"PATCH", id:rows[0].id, rating:3}))).status, 200)
  assert.equal(rows[0].rating, 3)
  assert.equal((await DELETE(request({method:"DELETE", id:rows[0].id}))).status, 200)
  assert.equal(rows.length, 0)
})

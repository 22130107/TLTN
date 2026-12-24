import test from "node:test"
import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
import { readFileSync } from "node:fs"
import { daysTogether, mergeMessages, unreadCount } from "../src/services/chatMessages.ts"
import worker from "../cloudflare-chat-worker/src/index.ts"
import { acceptCoupleRequest, createCoupleRequest, getCoupleStatus, unpairCouple, getRecentMessages, saveMessage, isCoupleParticipant } from "../cloudflare-chat-worker/src/db.ts"

const sample = { id: "one", couple_id: "room", sender_id: "partner", text: "Xin chào", type: "text", created_at: 1000 }

test("đồng bộ theo mã, không gộp các tin có cùng nội dung hoặc lẫn phòng", () => {
  const second = { ...sample, id: "two", created_at: 2000 }
  const local = { ...sample, delivery: "sending" }
  const merged = mergeMessages([local], [second, sample, sample, { ...second, id: "three", couple_id: "other" }], "room")
  assert.deepEqual(merged, [sample, second])
  assert.equal(unreadCount(merged, "me", sample.id), 1)
  assert.equal(unreadCount(merged, "partner", null), 0)
  assert.equal(unreadCount(merged, "me", second.id), 0)
})

test("ngày kỷ niệm tính theo lịch địa phương", () => {
  assert.equal(daysTogether("2026-12-31", new Date(2027, 0, 1, 0, 1)), 2)
})

function database(t) {
  const sqlite = new DatabaseSync(":memory:")
  t.after(() => sqlite.close())
  sqlite.exec(readFileSync(new URL("../cloudflare-chat-worker/schema.sql", import.meta.url), "utf8"))
  const db = {
    batch(statements) {
      sqlite.exec("BEGIN")
      try {
        const results = statements.map(statement => statement.run())
        sqlite.exec("COMMIT")
        return results
      } catch (error) {
        sqlite.exec("ROLLBACK")
        throw error
      }
    },
    prepare(query) {
      const statement = sqlite.prepare(query)
      return { bind(...values) {
        return {
          all: () => ({results: statement.all(...values)}),
          first: () => statement.get(...values),
          run: () => ({ success: true, meta: statement.run(...values) }),
        }
      } }
    },
  }
  return { db, sqlite }
}

test("gửi lại cùng mã qua HTTP chỉ ghi một bản, lịch sử trả về tin mới nhất", async t => {
  const { db } = database(t)
  async function send(clientId, text) {
    const req = new Request("http://localhost/api/couple/message", {
      method: "POST",
      body: JSON.stringify({coupleId: "room", senderId: "me", clientId, text}),
    })
    const response = await worker.fetch(req, { CHAT_DB: db })
    assert.equal(response.status, 200)
    return (await response.json()).message
  }
  const original = await send("test-id-1", "A")
  const repeated = await send("test-id-1", "B")
  assert.deepEqual(repeated, original)
  const later = await send("test-id-2", "A")
  assert.equal((await getRecentMessages(db, "room", 10)).length, 2)
  assert.equal((await getRecentMessages(db, "room", 1))[0].id, later.id)
})

test("D1 lỗi không được báo gửi thành công", async () => {
  const req = new Request("http://localhost/api/couple/message", {
    method: "POST", body: JSON.stringify({coupleId: "room", senderId: "me", text: "test"}),
  })
  const res = await worker.fetch(req, { CHAT_DB: {prepare() { throw new Error("offline") }} })
  assert.equal(res.status, 503)
  assert.equal((await res.json()).success, false)
})

test("chỉ thành viên cặp đang hoạt động được vào phòng, giữ các tin mới nhất khi trùng giờ", async t => {
  const { db, sqlite } = database(t)
  sqlite.exec("INSERT INTO couples (id,user_1,user_2,anniversary_date,created_at,updated_at) VALUES ('room','a','b','2026-01-01',1,1)")
  assert.equal(await isCoupleParticipant(db, "room", "a"), true)
  assert.equal(await isCoupleParticipant(db, "room", "other"), false)
  sqlite.exec("UPDATE couples SET status='separated'")
  assert.equal(await isCoupleParticipant(db, "room", "a"), false)
  for (const id of ["a","b","c"]) await saveMessage(db, {...sample, id}, 2)
  assert.deepEqual((await getRecentMessages(db, "room")).map(m => m.id), ["b","c"])
})

test("lời mời, kết đôi, hủy lời mời khác và tách đôi trên SQLite", async t => {
  const { db } = database(t)
  const invite = await createCoupleRequest(db, "a", "b")
  await createCoupleRequest(db, "c", "b")
  const paired = await acceptCoupleRequest(db, invite.request.id, "b")
  assert.equal(paired.success, true)
  assert.equal((await getCoupleStatus(db, "a")).couple.id, paired.couple.id)
  assert.equal((await getCoupleStatus(db, "c")).outgoingRequests.length, 0)
  assert.equal((await unpairCouple(db, paired.couple.id, "b")).success, true)
  assert.equal(await isCoupleParticipant(db, paired.couple.id, "a"), false)
})

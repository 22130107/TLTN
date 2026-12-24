import { test } from "node:test"
import { once } from "node:events"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { buildSync } from "esbuild"
import { Miniflare, convertV4MiniflareOptions, Response as WorkerResponse } from "miniflare"
import WebSocket from "ws"

const require = createRequire(import.meta.url)
const origin = "http://localhost:3000"
const room = "test-room"
const identities = new Map([["test-a", "alice"], ["test-b", "bob"]])

// Biên dịch route thật với Supabase Auth giả lập, luôn chuyển tiếp đến Worker thử nghiệm.
function loadRoute(url) {
  const source = buildSync({
    entryPoints: ["src/app/api/couple/[action]/route.ts"],
    write: false, platform: "node", format: "cjs", bundle: true,
    external: ["next/server", "@/lib/supabase/server"],
    define: { "process.env.CF_CHAT_WORKER_URL": JSON.stringify(url) },
  }).outputFiles[0].text
  const mod = {exports: {}}
  const server = {
    isSupabaseConfigured: true,
    createServerClient: () => ({ auth: { getUser: async token => {
      const id = identities.get(token)
      return {data: {user: id ? {id} : null}}
    } } }),
  }
  new Function("module","exports","require",source)(mod, mod.exports,
    name => name === "@/lib/supabase/server" ? server : require(name))
  return mod.exports
}

async function setup(t) {
  const script = buildSync({
    entryPoints: ["cloudflare-chat-worker/src/index.ts"],
    bundle: true, write: false, format: "esm",
  }).outputFiles[0].text
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script, compatibilityDate: "2024-11-01",
    host: "127.0.0.1", port: 0, d1Databases: ["CHAT_DB"], d1Persist: false,
    durableObjects: { CHAT_ROOMS: { className: "ChatRoom", useSQLite: true } },
    durableObjectsPersist: false,
    bindings: {
      ENVIRONMENT: "production", SUPABASE_URL: "https://auth.test",
      SUPABASE_ANON_KEY: "test", ALLOWED_ORIGINS: origin,
    },
    outboundService(req) {
      const token = req.headers.get("authorization")?.replace(/^Bearer /, "")
      const id = identities.get(token)
      const valid = req.url === "https://auth.test/auth/v1/user" && id
      return new WorkerResponse(JSON.stringify({ id }), {status: valid ? 200 : 401})
    },
  }))
  const clients = new Set()
  t.after(async () => {
    for (const ws of clients) ws.terminate()
    await mf.dispose()
  })
  const base = (await mf.ready).origin
  const db = await mf.getD1Database("CHAT_DB")
  const schema = readFileSync("cloudflare-chat-worker/schema.sql", "utf8")
  for (const sql of schema.replace(/--[^\n]*/g, "").split(";").filter(s => s.trim())) {
    await db.prepare(sql).run()
  }
  await db.prepare("INSERT INTO couples (id,user_1,user_2,anniversary_date,created_at,updated_at) VALUES (?, 'alice','bob','2026-01-01',1,1)").bind(room).run()
  const route = loadRoute(base)
  const wsUrl = base.replace("http:", "ws:")
  function connect(token) {
    const userId = identities.get(token)
    const ws = new WebSocket(wsUrl + "/?" + new URLSearchParams({coupleId: room, userId, token}), {origin})
    clients.add(ws)
    const events = []
    const waiters = new Set()
    ws.on("open", () => ws.send(JSON.stringify({type:"join", coupleId:room, userId})))
    ws.on("message", raw => {
      const event = {...JSON.parse(raw.toString()), at: performance.now()}
      events.push(event)
      for (const notify of waiters) notify(event)
    })
    ws.on("error", err => { for (const notify of waiters) notify({error: err}) })
    function next(type, check = () => true) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiters.delete(notify)
          reject(new Error(userId + " did not receive " + type))
        }, 3000)
        function notify(event) {
          if (!event.error && (event.type !== type || !check(event))) return
          clearTimeout(timer)
          waiters.delete(notify)
          if (event.error) reject(event.error)
          else resolve(event)
        }
        waiters.add(notify)
      })
    }
    return {ws, events, next, token, userId}
  }
  return {connect, route, db, wsUrl}
}

test("HTTP → Next.js → Worker → WebSocket hai chiều, không polling", {timeout: 25000}, async t => {
  const {connect, route, db} = await setup(t)
  const a = connect("test-a")
  const b = connect("test-b")
  await Promise.all([a.next("history"), b.next("history")])
  const typing = b.next("typing", event => event.userId === a.userId && event.isTyping)
  a.ws.send(JSON.stringify({ type: "typing", userId: a.userId, coupleId: room, isTyping: true }))
  await typing
  const delays = []
  for (let i = 0; i < 10; i++) {
    const [sender, recipient] = i % 2 ? [b,a] : [a,b]
    const type = i === 9 ? "heart" : "text"
    const text = type === "heart" ? "❤️" : "Gửi thử " + i
    const request = new Request(origin + "/api/couple/message", {
      method: "POST",
      headers: { authorization: "Bearer " + sender.token, "content-type":"application/json" },
      body: JSON.stringify({coupleId: room, senderId: sender.userId, type, text, clientId:"realtime-" + i}),
    })
    const echo = sender.next("new_message", event => event.message.text === text)
    const incoming = recipient.next("new_message", event => event.message.text === text)
    const start = performance.now()
    const [result, event] = await Promise.all([
      route.POST(request, {params:Promise.resolve({action:"message"})}),
      incoming,
      echo,
    ])
    const body = await result.json()
    assert.equal(result.status, 200, JSON.stringify(body))
    assert.equal(event.message.sender_id, sender.userId)
    assert.equal(event.message.type, type)
    assert.equal(event.message.id, body.message.id)
    delays.push(Math.round(event.at - start))
  }
  assert.equal((await db.prepare("SELECT count(*) AS n FROM couple_messages").first()).n, 10)
  for (const client of [a, b]) {
    const messages = client.events.filter(e => e.type === "new_message")
    assert.equal(messages.length, 10)
    assert.equal(new Set(messages.map(e => e.message.id)).size, 10)
  }
  t.diagnostic("HTTP → WS (ms): " + delays.join(", "))
  const offline = a.next("partner_status", event => !event.isOnline)
  b.ws.close()
  await offline
  const reconnected = connect("test-b")
  const history = await reconnected.next("history")
  assert.equal(history.messages.length, 10)
  assert.equal(history.messages.at(-1).text, "❤️")

  const closed = [a, reconnected].map(client => once(client.ws, "close"))
  const unpair = new Request(origin + "/api/couple/unpair", {
    method: "POST",
    headers: { authorization: "Bearer " + a.token, "content-type": "application/json" },
    body: JSON.stringify({ coupleId: room, userId: a.userId }),
  })
  const result = await route.POST(unpair, {params: Promise.resolve({action: "unpair"})})
  assert.equal(result.status, 200, await result.text())
  for (const [code] of await Promise.all(closed)) assert.equal(code, 4001)
})

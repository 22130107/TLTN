import { getRecentMessages, isCoupleParticipant, saveMessage } from "./db.ts"
import type { CoupleMessage, Env, WsClientAction, WsServerEvent } from "./types.ts"

interface Session {
  coupleId: string
  userId: string
}

// One Durable Object per couple owns every socket, even across Worker instances.
// Only the authenticated Worker can reach these internal endpoints.
export class ChatRoom {
  private state: DurableObjectState
  private env: Env

  constructor(state: DurableObjectState, env: Env) {
    this.state = state
    this.env = env
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (request.headers.get("Upgrade") === "websocket") {
      const coupleId = url.searchParams.get("coupleId")
      const userId = url.searchParams.get("userId")
      if (!coupleId || !userId) return new Response(null, { status: 400 })

      const [client, server] = Object.values(new WebSocketPair())
      this.state.acceptWebSocket(server)
      server.serializeAttachment({ coupleId, userId })
      this.broadcast({ type: "partner_status", isOnline: true }, userId)
      return new Response(null, { status: 101, webSocket: client })
    }

    if (url.pathname === "/message") {
      const message = await request.json<CoupleMessage>()
      this.broadcast({ type: "new_message", message })
    } else if (url.pathname === "/close") {
      for (const ws of this.state.getWebSockets()) {
        ws.close(4001, "Couple separated")
      }
    } else {
      return new Response(null, { status: 404 })
    }
    return new Response(null, { status: 204 })
  }

  private broadcast(event: WsServerEvent, excludeUserId?: string) {
    const data = JSON.stringify(event)
    for (const ws of this.state.getWebSockets()) {
      if (ws.readyState !== 1 || ws.deserializeAttachment().userId === excludeUserId) continue
      try {
        ws.send(data)
      } catch (err) {
        console.error("Could not send chat event", err)
      }
    }
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== "string" || !data || data.length > 8192) return
    const { coupleId, userId } = ws.deserializeAttachment() as Session
    if (!(await isCoupleParticipant(this.env.CHAT_DB, coupleId, userId))) {
      ws.close(4001, "Couple unavailable")
      return
    }

    let action: WsClientAction
    try {
      action = JSON.parse(data)
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Malformed JSON payload" }))
      return
    }
    switch (action?.type) {
      case "join": {
        const messages = await getRecentMessages(this.env.CHAT_DB, coupleId, 100)
        const isOnline = this.state.getWebSockets().some(
          other => other.readyState === 1 && other.deserializeAttachment().userId !== userId,
        )
        ws.send(JSON.stringify({ type: "history", messages }))
        ws.send(JSON.stringify({ type: "partner_status", isOnline }))
        break
      }
      case "message": {
        if (typeof action.text !== "string" || !action.text.trim()) return
        const message = await saveMessage(this.env.CHAT_DB, {
          id: `msg-${crypto.randomUUID()}`,
          couple_id: coupleId,
          sender_id: userId,
          text: action.text.trim().slice(0, 2000),
          type: action.msgType === "heart" ? "heart" : "text",
          status: "sent",
          created_at: Date.now(),
        })
        this.broadcast({ type: "new_message", message })
        break
      }
      case "typing":
        this.broadcast({ type: "typing", userId, isTyping: !!action.isTyping }, userId)
        break
      case "heart_ping":
        this.broadcast({ type: "heart_received", senderId: userId }, userId)
        break
    }
  }

  webSocketClose(ws: WebSocket) {
    const { userId } = ws.deserializeAttachment() as Session
    ws.close()
    const stillOnline = this.state.getWebSockets().some(
      other => other !== ws && other.readyState === 1 && other.deserializeAttachment().userId === userId,
    )
    if (!stillOnline) this.broadcast({ type: "partner_status", isOnline: false }, userId)
  }

  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws)
  }
}

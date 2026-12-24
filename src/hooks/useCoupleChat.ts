"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { fetchCoupleMessages, sendCoupleMessageHttp } from "@/services/coupleService"
import { mergeMessages, unreadCount, type ChatMessage } from "@/services/chatMessages"
import type { WsServerEvent } from "@/types/couple"

// ChatSession được gắn key theo tài khoản và phòng để không giữ dữ liệu khi đổi người dùng.
export function useCoupleChat(room: string | undefined, userId: string | undefined, visible: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isConnected, setConnected] = useState(false)
  const [partnerOnline, setOnline] = useState(false)
  const [partnerTyping, setTyping] = useState(false)
  const [heartReceivedTimestamp, setHeart] = useState<number | null>(null)
  const [syncError, setSyncError] = useState(false)
  const [loading, setLoading] = useState(Boolean(room))
  const [focused, setFocused] = useState(!document.hidden && document.hasFocus())
  const socket = useRef<WebSocket | null>(null)
  const busy = useRef(false)
  const active = useRef(true)
  const transmitting = useRef(new Set<string>())
  const seenKey = `hyun_seen:${userId}:${room}`
  const [seen, setSeen] = useState(() => {
    try { return localStorage.getItem(seenKey) } catch { return null }
  })

  const sync = useCallback(async () => {
    if (!room || !userId || busy.current || document.hidden) return
    busy.current = true
    try {
      const history = await fetchCoupleMessages(room)
      if (!active.current) return
      setMessages(prev => mergeMessages(prev, history, room))
      setSyncError(false)
    } catch {
      if (active.current) setSyncError(true)
    } finally {
      busy.current = false
      if (active.current) setLoading(false)
    }
  }, [room, userId])

  useEffect(() => {
    if (!room || !userId) return
    active.current = true
    const onFocus = () => {
      setFocused(!document.hidden && document.hasFocus())
      if (document.hasFocus()) void sync()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === seenKey) setSeen(event.newValue)
    }
    window.addEventListener("storage", onStorage)
    window.addEventListener("focus", onFocus)
    window.addEventListener("blur", onFocus)
    window.addEventListener("online", onFocus)
    document.addEventListener("visibilitychange", onFocus)
    void sync()
    return () => {
      active.current = false
      window.removeEventListener("storage", onStorage)
      window.removeEventListener("focus", onFocus)
      window.removeEventListener("blur", onFocus)
      window.removeEventListener("online", onFocus)
      document.removeEventListener("visibilitychange", onFocus)
    }
  }, [room, userId, sync, seenKey])

  useEffect(() => {
    if (!room) return
    if (visible) void sync()
    const timer = window.setInterval(sync, !visible ? 30000 : isConnected ? 12000 : 4000)
    return () => window.clearInterval(timer)
  }, [room, visible, isConnected, sync])

  const lastReceived = messages.findLast(m => m.sender_id !== userId)?.id
  useEffect(() => {
    if (!visible || !focused || !lastReceived || loading) return
    setSeen(lastReceived)
    try { localStorage.setItem(seenKey, lastReceived) } catch {}
  }, [visible, focused, lastReceived, seenKey, loading])

  useEffect(() => {
    if (!room || !userId) return
    let closed = false
    let reconnect: number | undefined
    let typingTimer: number | undefined
    const base = process.env.NEXT_PUBLIC_CF_CHAT_WS_URL ||
      (["localhost", "127.0.0.1"].includes(location.hostname)
        ? "ws://127.0.0.1:8787" : "wss://hyun-couple-chat-worker.hyundate.workers.dev")
    const connect = async () => {
      try {
        const { data } = await supabase.auth.getSession()
        if (closed || !data.session || data.session.user.id !== userId) return
        const url = new URL(base)
        url.searchParams.set("coupleId", room)
        url.searchParams.set("userId", userId)
        url.searchParams.set("token", data.session.access_token)
        const ws = new WebSocket(url)
        socket.current = ws
        ws.onopen = () => {
          if (closed) return
          setConnected(true)
          ws.send(JSON.stringify({ type: "join", coupleId: room, userId }))
        }
        ws.onmessage = event => {
          if (closed) return
          let data: WsServerEvent
          try { data = JSON.parse(event.data) } catch { return }
          if (data.type === "history") {
            const history = data.messages
            setMessages(prev => mergeMessages(prev, history, room))
            setLoading(false)
            setSyncError(false)
          } else if (data.type === "new_message") {
            const msg = data.message
            if (msg.couple_id !== room) return
            setMessages(prev => mergeMessages(prev, [msg], room))
            if (msg.sender_id !== userId) {
              setTyping(false)
              if (msg.type === "heart") setHeart(Date.now())
            }
          } else if (data.type === "partner_status") {
            setOnline(data.isOnline)
          } else if (data.type === "typing" && data.userId !== userId) {
            setTyping(data.isTyping)
            window.clearTimeout(typingTimer)
            typingTimer = window.setTimeout(() => setTyping(false), 3000)
          } else if (data.type === "heart_received" && data.senderId !== userId) {
            setHeart(Date.now())
          }
        }
        ws.onclose = event => {
          if (closed) return
          socket.current = null
          setConnected(false)
          setOnline(false)
          setTyping(false)
          if (event.code !== 4001) reconnect = window.setTimeout(connect, 5000)
        }
      } catch {
        if (!closed) reconnect = window.setTimeout(connect, 8000)
      }
    }
    void connect()
    return () => {
      closed = true
      window.clearTimeout(reconnect)
      window.clearTimeout(typingTimer)
      socket.current?.close()
      socket.current = null
    }
  }, [room, userId])

  async function send(text: string, type: "text" | "heart", clientId: string = crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("")) {
    if (!room || !userId || !text.trim() || text.length > 2000 || transmitting.current.has(clientId)) return
    transmitting.current.add(clientId)
    const id = `msg-${room}-${userId}-${clientId}`
    const queued: ChatMessage = {
      id, clientId, couple_id: room, sender_id: userId, text: text.trim(),
      type, created_at: Date.now(), delivery: "sending",
    }
    setMessages(prev => mergeMessages(prev, [queued], room))
    const res = await sendCoupleMessageHttp(room, userId, queued.text, type, clientId)
    transmitting.current.delete(clientId)
    if (!active.current) return
    const saved = res.message
    if (res.success && saved) {
      setMessages(prev => mergeMessages(prev.filter(m => m.id !== id), [saved], room))
      if (type === "heart") setHeart(Date.now())
    } else {
      setMessages(prev => prev.map(m =>
        m.id === id && m.delivery === "sending" ? { ...m, delivery: "failed" } : m))
    }
  }

  const sendTyping = useCallback((isTyping: boolean) => {
    if (socket.current?.readyState === WebSocket.OPEN) {
      socket.current.send(JSON.stringify({ type: "typing", coupleId: room, userId, isTyping }))
    }
  }, [room, userId])

  return {
    messages, isConnected, partnerOnline, partnerTyping, heartReceivedTimestamp,
    loading, syncError, sync, sendTyping,
    unread: userId ? unreadCount(messages, userId, seen) : 0,
    sendMessage: (text: string) => send(text, "text"),
    sendHeart: () => send("❤️", "heart"),
    retry: (message: ChatMessage) => send(message.text, message.type === "heart" ? "heart" : "text", message.clientId),
  }
}

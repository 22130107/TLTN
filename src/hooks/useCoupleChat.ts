"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import type {
  CoupleMessage,
  WsServerEvent,
  WsClientAction,
} from "@/types/couple"
import {
  fetchCoupleMessages,
  sendCoupleMessageHttp,
} from "@/services/coupleService"
import { supabase } from "@/lib/supabase/client"
import type { RealtimeChannel } from "@supabase/supabase-js"

interface UseCoupleChatOptions {
  wsUrl?: string
}

/**
 * Trợ thủ hợp nhất và khử trùng lặp tin nhắn (kể cả tin optimistic và tin từ DB)
 */
function mergeMessages(
  prev: CoupleMessage[],
  incoming: CoupleMessage[],
): CoupleMessage[] {
  const result = [...prev]

  for (const newMsg of incoming) {
    // 1. Trùng lặp ID tuyệt đối
    const existingIndex = result.findIndex((m) => m.id === newMsg.id)
    if (existingIndex !== -1) {
      result[existingIndex] = { ...result[existingIndex], ...newMsg }
      continue
    }

    // 2. Khớp tin nhắn Optimistic tạm thời với tin nhắn chính thức từ DB
    const optIndex = result.findIndex(
      (m) =>
        (m.id.startsWith("opt-") || m.id.startsWith("local-")) &&
        m.sender_id === newMsg.sender_id &&
        m.text === newMsg.text &&
        Math.abs(
          (typeof m.created_at === "number"
            ? m.created_at
            : new Date(m.created_at).getTime()) -
            (typeof newMsg.created_at === "number"
              ? newMsg.created_at
              : new Date(newMsg.created_at).getTime()),
        ) < 10000,
    )

    if (optIndex !== -1) {
      result[optIndex] = newMsg
      continue
    }

    result.push(newMsg)
  }

  // Sắp xếp theo thứ tự thời gian tăng dần
  result.sort((a, b) => {
    const timeA =
      typeof a.created_at === "number"
        ? a.created_at
        : new Date(a.created_at).getTime()
    const timeB =
      typeof b.created_at === "number"
        ? b.created_at
        : new Date(b.created_at).getTime()
    return timeA - timeB
  })

  return result
}

export function useCoupleChat(
  coupleId: string | undefined,
  userId: string | undefined,
  options?: UseCoupleChatOptions,
) {
  const [messages, setMessages] = useState<CoupleMessage[]>([])
  const [isConnected, setIsConnected] = useState<boolean>(false)
  const [partnerOnline, setPartnerOnline] = useState<boolean>(false)
  const [partnerTyping, setPartnerTyping] = useState<boolean>(false)
  const [heartReceivedTimestamp, setHeartReceivedTimestamp] =
    useState<number | null>(null)

  const socketRef = useRef<WebSocket | null>(null)
  const supabaseChannelRef = useRef<RealtimeChannel | null>(null)
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const isMountedRef = useRef<boolean>(true)

  const baseWsUrl =
    options?.wsUrl ||
    process.env.NEXT_PUBLIC_CF_CHAT_WS_URL ||
    (typeof window !== "undefined" &&
    window.location.hostname === "localhost"
      ? "ws://127.0.0.1:8787"
      : "wss://hyun-couple-chat-worker.hyundate.workers.dev")

  // 1. Kênh Supabase Realtime (Broadcast & Presence toàn cầu tức thì)
  useEffect(() => {
    isMountedRef.current = true
    if (!coupleId || !userId) return

    const channel = supabase.channel(`couple-chat:${coupleId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: userId },
      },
    })
    supabaseChannelRef.current = channel

    channel
      .on("broadcast", { event: "new_message" }, ({ payload }) => {
        if (!isMountedRef.current || !payload?.message) return
        setMessages((prev) => mergeMessages(prev, [payload.message]))
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!isMountedRef.current) return
        if (payload?.userId && payload.userId !== userId) {
          setPartnerTyping(Boolean(payload.isTyping))
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
          if (payload.isTyping) {
            typingTimeoutRef.current = setTimeout(() => {
              if (isMountedRef.current) setPartnerTyping(false)
            }, 3000)
          }
        }
      })
      .on("broadcast", { event: "heart_received" }, ({ payload }) => {
        if (!isMountedRef.current) return
        if (payload?.senderId && payload.senderId !== userId) {
          setHeartReceivedTimestamp(Date.now())
        }
      })
      .on("presence", { event: "sync" }, () => {
        if (!isMountedRef.current) return
        const state = channel.presenceState()
        let isPartnerFound = false
        for (const key of Object.keys(state)) {
          if (key !== userId) {
            isPartnerFound = true
            break
          }
          const presences = state[key] as Array<{ userId?: string }>
          if (presences.some((p) => p.userId && p.userId !== userId)) {
            isPartnerFound = true
            break
          }
        }
        setPartnerOnline(isPartnerFound)
      })

    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED" && isMountedRef.current) {
        setIsConnected(true)
        try {
          await channel.track({ userId, onlineAt: Date.now() })
        } catch {}
      }
    })

    return () => {
      supabaseChannelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [coupleId, userId])

  // 2. Kênh Cloudflare WebSocket dự phòng
  const connectCloudflareWs = useCallback(() => {
    if (!coupleId || !userId) return
    if (socketRef.current) {
      try {
        socketRef.current.close()
      } catch {}
      socketRef.current = null
    }

    try {
      const urlWithParams = `${baseWsUrl}?coupleId=${encodeURIComponent(coupleId)}&userId=${encodeURIComponent(userId)}`
      const ws = new WebSocket(urlWithParams)
      socketRef.current = ws

      ws.onopen = () => {
        if (!isMountedRef.current) return
        setIsConnected(true)
        const joinAction: WsClientAction = {
          type: "join",
          coupleId,
          userId,
        }
        ws.send(JSON.stringify(joinAction))
      }

      ws.onmessage = (event) => {
        if (!isMountedRef.current) return
        try {
          const data = JSON.parse(event.data) as WsServerEvent
          switch (data.type) {
            case "history": {
              if (data.messages && data.messages.length > 0) {
                setMessages((prev) => mergeMessages(prev, data.messages))
              }
              break
            }
            case "new_message": {
              setMessages((prev) => mergeMessages(prev, [data.message]))
              break
            }
            case "typing": {
              if (data.userId !== userId) {
                setPartnerTyping(data.isTyping)
                if (typingTimeoutRef.current) {
                  clearTimeout(typingTimeoutRef.current)
                }
                if (data.isTyping) {
                  typingTimeoutRef.current = setTimeout(() => {
                    if (isMountedRef.current) {
                      setPartnerTyping(false)
                    }
                  }, 3000)
                }
              }
              break
            }
            case "partner_status": {
              setPartnerOnline((prev) => prev || data.isOnline)
              break
            }
            case "heart_received": {
              if (data.senderId !== userId) {
                setHeartReceivedTimestamp(Date.now())
              }
              break
            }
          }
        } catch {}
      }

      ws.onclose = () => {
        if (!isMountedRef.current) return
        if (reconnectTimeoutRef.current)
          clearTimeout(reconnectTimeoutRef.current)
        reconnectTimeoutRef.current = setTimeout(() => {
          if (isMountedRef.current && coupleId && userId) {
            connectCloudflareWs()
          }
        }, 3500)
      }

      ws.onerror = () => {
        // Tự động bỏ qua lỗi ngầm nếu Cloudflare WS không khả dụng
      }
    } catch {}
  }, [baseWsUrl, coupleId, userId])

  useEffect(() => {
    connectCloudflareWs()

    return () => {
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current)
      if (socketRef.current) {
        socketRef.current.close()
      }
    }
  }, [connectCloudflareWs])

  // 3. Cơ chế đồng bộ tin nhắn qua HTTP định kỳ (Polling Fallback & Window Focus)
  useEffect(() => {
    if (!coupleId) return

    let isSubscribed = true

    const syncMessages = async () => {
      if (typeof document !== "undefined" && document.hidden) return
      try {
        const history = await fetchCoupleMessages(coupleId, 100)
        if (isSubscribed && history && history.length > 0) {
          setMessages((prev) => mergeMessages(prev, history))
        }
      } catch {}
    }

    // Tải tin nhắn ban đầu ngay khi mount
    syncMessages()

    // Kiểm tra định kỳ mỗi 3.5 giây đảm bảo không bỏ sót tin nhắn
    const intervalId = setInterval(syncMessages, 3500)

    // Đồng bộ tức thì khi người dùng quay lại tab trình duyệt
    const handleFocus = () => {
      syncMessages()
    }
    window.addEventListener("focus", handleFocus)

    return () => {
      isSubscribed = false
      clearInterval(intervalId)
      window.removeEventListener("focus", handleFocus)
    }
  }, [coupleId])

  // Dọn dẹp chung khi unmount
  useEffect(() => {
    return () => {
      isMountedRef.current = false
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    }
  }, [])

  // Gửi tin nhắn tức thì (Optimistic + Realtime Broadcast + HTTP Persistence)
  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || !coupleId || !userId) return

      const optId = `opt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
      const optimisticMsg: CoupleMessage = {
        id: optId,
        couple_id: coupleId,
        sender_id: userId,
        text: trimmed,
        type: "text",
        status: "sent",
        created_at: Date.now(),
      }

      // 1. Cập nhật giao diện người gửi tức thì (không cần đợi mạng)
      setMessages((prev) => mergeMessages(prev, [optimisticMsg]))

      // 2. Phát sóng tức thì đến đối phương qua Supabase Realtime (< 50ms)
      if (supabaseChannelRef.current) {
        supabaseChannelRef.current.send({
          type: "broadcast",
          event: "new_message",
          payload: { message: optimisticMsg },
        })
      }

      // 3. Gửi thêm qua Cloudflare WS nếu đang kết nối
      if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
        try {
          const clientAction: WsClientAction = {
            type: "message",
            coupleId,
            senderId: userId,
            text: trimmed,
            msgType: "text",
          }
          socketRef.current.send(JSON.stringify(clientAction))
        } catch {}
      }

      // 4. Lưu bền vững vào cơ sở dữ liệu qua HTTP API
      try {
        const res = await sendCoupleMessageHttp(
          coupleId,
          userId,
          trimmed,
          "text",
        )
        if (res.success && res.message && isMountedRef.current) {
          setMessages((prev) => mergeMessages(prev, [res.message!]))
        }
      } catch (err) {
        console.warn("HTTP message persistence warning:", err)
      }
    },
    [coupleId, userId],
  )

  // Báo trạng thái đang soạn tin nhắn
  const sendTyping = useCallback(
    (isTyping: boolean) => {
      if (!coupleId || !userId) return

      if (supabaseChannelRef.current) {
        supabaseChannelRef.current.send({
          type: "broadcast",
          event: "typing",
          payload: { userId, isTyping },
        })
      }

      if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
        try {
          const typingAction: WsClientAction = {
            type: "typing",
            coupleId,
            userId,
            isTyping,
          }
          socketRef.current.send(JSON.stringify(typingAction))
        } catch {}
      }
    },
    [coupleId, userId],
  )

  // Bắn tim tức thì (Heart Ping)
  const sendHeart = useCallback(async () => {
    if (!coupleId || !userId) return

    setHeartReceivedTimestamp(Date.now())

    const optId = `opt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
    const heartMsg: CoupleMessage = {
      id: optId,
      couple_id: coupleId,
      sender_id: userId,
      text: "❤️",
      type: "heart",
      status: "sent",
      created_at: Date.now(),
    }

    setMessages((prev) => mergeMessages(prev, [heartMsg]))

    if (supabaseChannelRef.current) {
      supabaseChannelRef.current.send({
        type: "broadcast",
        event: "heart_received",
        payload: { senderId: userId },
      })
      supabaseChannelRef.current.send({
        type: "broadcast",
        event: "new_message",
        payload: { message: heartMsg },
      })
    }

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      try {
        const heartAction: WsClientAction = {
          type: "heart_ping",
          coupleId,
          senderId: userId,
        }
        socketRef.current.send(JSON.stringify(heartAction))
      } catch {}
    }

    try {
      const res = await sendCoupleMessageHttp(coupleId, userId, "❤️", "heart")
      if (res.success && res.message && isMountedRef.current) {
        setMessages((prev) => mergeMessages(prev, [res.message!]))
      }
    } catch (err) {
      console.warn("HTTP heart persistence warning:", err)
    }
  }, [coupleId, userId])

  return {
    messages,
    isConnected,
    partnerOnline,
    partnerTyping,
    heartReceivedTimestamp,
    sendMessage,
    sendTyping,
    sendHeart,
  }
}

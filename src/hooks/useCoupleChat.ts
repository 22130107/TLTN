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

const STORAGE_KEY_PREFIX = "hyun_couple_messages_"

/**
 * Đọc dữ liệu tin nhắn từ bộ nhớ máy khách (localStorage) như Zalo
 */
function loadLocalMessages(coupleId: string): CoupleMessage[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${coupleId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Lưu dữ liệu tin nhắn vào máy khách (localStorage)
 */
function saveLocalMessages(coupleId: string, messages: CoupleMessage[]): void {
  if (typeof window === "undefined") return
  try {
    // Lưu tối đa 300 tin nhắn gần nhất trên máy khách
    const recent = messages.slice(-300)
    localStorage.setItem(
      `${STORAGE_KEY_PREFIX}${coupleId}`,
      JSON.stringify(recent),
    )
  } catch {}
}

/**
 * Trợ thủ hợp nhất và khử trùng lặp tin nhắn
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

    // 2. Khớp tin nhắn Optimistic tạm thời với tin nhắn từ DB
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
        ) < 15000,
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
  // Khởi tạo tin nhắn ngay lập tức từ bộ nhớ máy khách (0ms latency như Zalo)
  const [messages, setMessages] = useState<CoupleMessage[]>(() => {
    if (coupleId) {
      return loadLocalMessages(coupleId)
    }
    return []
  })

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

  // Nạp tin nhắn từ máy khách khi coupleId thay đổi
  useEffect(() => {
    if (coupleId) {
      const local = loadLocalMessages(coupleId)
      if (local.length > 0) {
        setMessages(local)
      }
    }
  }, [coupleId])

  // Tự động lưu tin nhắn vào máy khách (localStorage) mỗi khi có thay đổi
  useEffect(() => {
    if (coupleId && messages.length > 0) {
      saveLocalMessages(coupleId, messages)
    }
  }, [coupleId, messages])

  // 1. Kênh BroadcastChannel đồng bộ 0ms giữa các tab / cửa sổ trên cùng máy khách
  useEffect(() => {
    if (
      !coupleId ||
      typeof window === "undefined" ||
      !("BroadcastChannel" in window)
    )
      return

    const bc = new BroadcastChannel(`hyun_couple_chat_${coupleId}`)

    bc.onmessage = (event) => {
      const data = event.data
      if (!data || !isMountedRef.current) return

      if (data.type === "new_message" && data.message) {
        setMessages((prev) => mergeMessages(prev, [data.message]))
      } else if (data.type === "typing") {
        if (data.userId !== userId) {
          setPartnerTyping(Boolean(data.isTyping))
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
          if (data.isTyping) {
            typingTimeoutRef.current = setTimeout(() => {
              if (isMountedRef.current) setPartnerTyping(false)
            }, 3000)
          }
        }
      } else if (data.type === "heart") {
        if (data.senderId !== userId) {
          setHeartReceivedTimestamp(Date.now())
        }
      }
    }

    return () => {
      bc.close()
    }
  }, [coupleId, userId])

  // 2. Kênh Supabase Realtime (Broadcast & Presence toàn cầu tức thì giữa các thiết bị)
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

  // 3. Kênh Cloudflare WebSocket dự phòng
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
        // Tự động bỏ qua lỗi ngầm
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

  // 4. Đồng bộ định kỳ với cơ sở dữ liệu ngầm (Polling Fallback mỗi 2.5s & Focus Sync)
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

    // Tải tin nhắn ngầm ban đầu
    syncMessages()

    // Đồng bộ mỗi 2.5 giây khi tab đang mở
    const intervalId = setInterval(syncMessages, 2500)

    // Đồng bộ ngay lập tức khi người dùng quay lại tab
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

  // Gửi tin nhắn tức thì (Optimistic + LocalStorage + Realtime Broadcast + HTTP Persistence)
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

      // 1. Cập nhật state & lưu ngay vào máy khách (0ms)
      setMessages((prev) => mergeMessages(prev, [optimisticMsg]))

      // 2. Đồng bộ tức thì giữa các tab cùng trình duyệt qua BroadcastChannel
      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        try {
          const bc = new BroadcastChannel(`hyun_couple_chat_${coupleId}`)
          bc.postMessage({ type: "new_message", message: optimisticMsg })
          bc.close()
        } catch {}
      }

      // 3. Phát sóng Supabase Realtime tức thì đến thiết bị của người nhận (< 50ms)
      if (supabaseChannelRef.current) {
        try {
          supabaseChannelRef.current.send({
            type: "broadcast",
            event: "new_message",
            payload: { message: optimisticMsg },
          })
        } catch {}
      }

      // 4. Gửi thêm qua Cloudflare WS nếu đang kết nối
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

      // 5. Lưu bền vững vào cơ sở dữ liệu qua HTTP API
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

      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        try {
          const bc = new BroadcastChannel(`hyun_couple_chat_${coupleId}`)
          bc.postMessage({ type: "typing", userId, isTyping })
          bc.close()
        } catch {}
      }

      if (supabaseChannelRef.current) {
        try {
          supabaseChannelRef.current.send({
            type: "broadcast",
            event: "typing",
            payload: { userId, isTyping },
          })
        } catch {}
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

    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      try {
        const bc = new BroadcastChannel(`hyun_couple_chat_${coupleId}`)
        bc.postMessage({ type: "heart", senderId: userId })
        bc.postMessage({ type: "new_message", message: heartMsg })
        bc.close()
      } catch {}
    }

    if (supabaseChannelRef.current) {
      try {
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
      } catch {}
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

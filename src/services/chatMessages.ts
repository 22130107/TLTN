import type { CoupleMessage } from "@/types/couple"

export type ChatMessage = CoupleMessage & {
  clientId?: string
  delivery?: "sending" | "failed"
}

export function mergeMessages(
  current: ChatMessage[], incoming: CoupleMessage[], room: string,
): ChatMessage[] {
  const byId = new Map(current.filter(m => m.couple_id === room).map(m => [m.id, m]))
  for (const message of incoming) {
    if (message.couple_id === room && message.id) byId.set(message.id, message)
  }
  const sorted = [...byId.values()].sort((a, b) =>
    new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
  return sorted.filter((m, i) => m.delivery || i >= sorted.length - 300)
}

export function unreadCount(messages: ChatMessage[], userId: string, seen: string | null) {
  const index = messages.findIndex(m => m.id === seen)
  return messages.slice(index + 1).filter(m => m.sender_id !== userId).length
}

export function daysTogether(date: string, now = new Date()) {
  const start = Date.parse(date + "T00:00:00Z")
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Number.isFinite(start) ? Math.max(1, Math.floor((today - start) / 86400000) + 1) : 1
}

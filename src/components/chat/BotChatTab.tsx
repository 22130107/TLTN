"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { useAuth } from "@/contexts/AuthContext"
import { useFavorites } from "@/contexts/FavoritesContext"

interface Choice { href: string; title: string; detail?: string }
interface Message { text: string; mine?: boolean; choices?: Choice[] }
type Place = { id: string; name: string; district: string | null; price_range: string | null; tags: string[] | null }

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()
}

const welcome: Message = {
  text: "Bạn muốn ăn gì? Nhập món hoặc khu vực, ví dụ “cơm tấm Quận 1”. Mình cũng có thể mở danh sách quán đã lưu hoặc giúp bạn bắt đầu một Food Tour.",
}

export default function BotChatTab() {
  const { user, openAuthModal } = useAuth()
  const { favorites } = useFavorites()
  const [input, setInput] = useState("")
  const [messages, setMessages] = useState<Message[]>([welcome])
  const [busy, setBusy] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const catalog = useRef<Place[]>([])
  const version = useRef(0)
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages, busy])

  async function reply(text: string): Promise<Message> {
    const query = normalize(text)
    if (/lich hen|lich trinh|food tour|hen ho|ngan sach/.test(query)) {
      return {
        text: "Chọn Lập Tour Hẹn Hò để đặt ngân sách, số người và khu vực. Bạn cũng có thể thêm từng quán vào lịch.",
        choices: [{ href: "/schedule", title: "Mở lịch trình & bản đồ" }],
      }
    }
    if (/yeu thich|da luu/.test(query)) {
      if (!user) return { text: "Bạn hãy đăng nhập để xem các quán đã lưu." }
      return {
        text: favorites.length ? "Các quán bạn đã lưu gần đây" : "Bạn chưa lưu quán nào. Nhấn biểu tượng tim tại quán bạn thích.",
        choices: [...favorites.slice(0, 3).map(f => ({ href: "/places/" + f.place_id, title: f.place.name })),
          { href: "/profile?tab=favorites", title: "Xem danh sách yêu thích" }],
      }
    }
    if (query === "xin chao" || query === "chao" || !query) return welcome
    const words = query.replace(/\b(goi y|cho minh|tim quan|tim|minh muon an|o dau)\b/g, " ").trim().split(/\s+/)
    if (!words[0]) return welcome
    if (!catalog.current.length) {
      const { data, error } = await supabase.from("places")
        .select("id, name, district, price_range, tags").order("rating", { ascending: false })
      if (error) throw error
      catalog.current = data || []
    }
    const choices = catalog.current.filter(place => {
      const tokens = new Set(normalize([place.name, place.district, ...(place.tags || [])].join(" ")).split(" "))
      return words.every(word => tokens.has(word))
    }).slice(0, 3).map(place => ({
      title: place.name,
      href: "/places/" + place.id,
      detail: [place.district, place.price_range].filter(Boolean).join(" · "),
    }))
    return {
      text: choices.length ? "Mình tìm được các quán sau. Chọn một quán để xem chi tiết." : "Chưa tìm thấy quán phù hợp. Thử tên món ngắn hơn hoặc chọn khu vực trong Khám phá.",
      choices: choices.length ? choices : [{ title: "Khám phá địa điểm", href: "/places" }],
    }
  }

  async function send(value: string) {
    const text = value.trim()
    if (!text || busy) return
    const generation = version.current
    setBusy(true)
    setInput("")
    setMessages(prev => [...prev, { text, mine: true }])
    try {
      const result = await reply(text)
      if (generation === version.current) setMessages(prev => [...prev, result])
    } catch {
      if (generation === version.current) setMessages(prev => [...prev, { text: "Chưa tải được danh sách quán. Hãy thử lại sau." }])
    } finally {
      if (generation === version.current) setBusy(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#161616] text-[13px] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs">
        <span className="font-semibold">Tra cứu địa điểm</span>
        <button className="text-rose-300" onClick={() => {
          version.current++
          setInput("")
          setBusy(false)
          setMessages([welcome])
        }}>Bắt đầu lại</button>
      </div>
      <div ref={list} role="log" aria-label="Trợ lý HYUN" className="flex-1 select-text space-y-3 overflow-y-auto p-3">
        {messages.map((message, index) => (
          <div key={index} className={message.mine ? "ml-auto max-w-[85%]" : "max-w-[92%]"}>
            <p className={`break-words rounded-2xl px-3 py-2 ${message.mine ? "bg-[#bc294c]" : "bg-[#2b2b2b]"}`}>{message.text}</p>
            {message.choices?.map(choice => (
              <Link key={choice.href} href={choice.href} onClick={() => window.dispatchEvent(new Event("minimize-chatbox"))}
                className="mt-1 block rounded-xl border border-rose-300/30 px-3 py-2 hover:bg-rose-300/10">
                <span className="font-semibold text-rose-200">{choice.title} →</span>
                {choice.detail && <span className="block text-xs text-white/70">{choice.detail}</span>}
              </Link>
            ))}
          </div>
        ))}
        {busy && <p className="text-white/70">Đang tìm quán…</p>}
      </div>
      <div className="flex flex-wrap gap-1 px-3 py-2">
        {["Cơm tấm", "Cà phê", "Quán đã lưu", "Food Tour"].map(label => (
          <button key={label} disabled={busy} onClick={() => {
            if (!user && label === "Quán đã lưu") {
              window.dispatchEvent(new Event("minimize-chatbox"))
              openAuthModal("login")
            } else void send(label)
          }} className="rounded-full border border-white/25 px-2 py-1 text-[11px] hover:bg-white/10">{label}</button>
        ))}
      </div>
      <form onSubmit={e => { e.preventDefault(); void send(input) }} className="flex gap-2 border-t border-white/15 p-3">
        <input value={input} onChange={e => setInput(e.target.value)} maxLength={160} aria-label="Hỏi trợ lý HYUN"
          placeholder="Nhập món hoặc khu vực…" className="min-w-0 flex-1 rounded-full bg-white/10 px-3 py-2" />
        <button type="submit" disabled={!input.trim() || busy} className="rounded-full bg-rose-700 px-4 font-bold disabled:opacity-50">Gửi</button>
      </form>
    </div>
  )
}

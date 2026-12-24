"use client"

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { supabase, isSupabaseConfigured } from "@/lib/supabase/client"
import type { ReviewRow } from "@/lib/supabase/types"

type Reviews = {
  rows: ReviewRow[]
  replies: Record<string,string>
  loading: boolean
  failed: boolean
  reload: () => void
  change: (row: ReviewRow, remove: boolean) => void
}

const ReviewContext = createContext<Reviews | null>(null)

export function PlaceReviewsProvider({ placeId, children }: { placeId: string; children: ReactNode }) {
  const [replies, setReplies] = useState<Record<string,string>>({})
  const [rows, setRows] = useState<ReviewRow[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setFailed(false)
      try {
        if (!isSupabaseConfigured) throw new Error()
        const list: ReviewRow[] = []
        for (;;) {
          const { data, error } = await supabase.from("reviews").select("*")
            .eq("place_id", placeId).order("created_at", { ascending: false })
            .order("id").range(list.length, list.length + 499)
          if (!active) return
          if (error) throw error
          list.push(...data)
          if (data.length < 500) break
        }
        setRows(list)
        if (list.length) {
          const {data} = await supabase.from("review_replies").select("review_id,reply,reviews!inner(place_id)")
            .eq("reviews.place_id",placeId)
          if (active && data) setReplies(Object.fromEntries(data.map(row => [row.review_id,row.reply])))
        }
      } catch {
        if (active) setFailed(true)
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [placeId, version])

  function change(row: ReviewRow, remove: boolean) {
    setRows(prev => {
      if (remove) return prev.filter(r => r.id !== row.id)
      if (prev.some(r => r.id === row.id)) return prev.map(r => r.id === row.id ? row : r)
      return [row, ...prev]
    })
  }
  return <ReviewContext.Provider value={{ rows, replies, loading, failed, change, reload: () => setVersion(v => v + 1) }}>
    {children}
  </ReviewContext.Provider>
}

function average(rows: ReviewRow[]) {
  return (rows.reduce((sum, r) => sum + Number(r.rating), 0) / rows.length).toFixed(1)
}

export function PlaceRating({ fallback }: { fallback: number }) {
  const state = useContext(ReviewContext)
  return <a href="#danh-gia" className="hover:underline underline-offset-4">
    {state?.rows.length
      ? `${average(state.rows)} (${state.rows.length} đánh giá HYUN)`
      : `${fallback.toFixed(1)} · Điểm tham khảo`}
  </a>
}

const descriptions = ["Chọn số sao", "Rất tệ", "Chưa tốt", "Bình thường", "Tốt", "Tuyệt vời"]
const actionClass = "rounded-lg border border-slate-800 px-3 py-2 text-xs font-bold shadow-[2px_2px_0_#1E293B] disabled:opacity-50"

export default function PlaceReviews({ placeId }: { placeId: string }) {
  const { user, openAuthModal } = useAuth()
  const state = useContext(ReviewContext)
  const [limit, setLimit] = useState(5)
  const [filter, setFilter] = useState(0)
  if (!state) return null
  const { rows, loading, failed, reload } = state
  const own = rows.find(r => r.user_id === user?.id)
  const visible = rows.filter(r => r.id !== own?.id && (!filter || r.rating === filter))
  return (
    <section id="danh-gia" aria-label="Đánh giá quán" className="scroll-mt-24 rounded-2xl border border-slate-800 bg-white p-5 sm:p-7 shadow-[2px_2px_0_#1E293B]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black">Đánh giá từ cộng đồng</h2>
        {!!rows.length && <span className="rounded-xl border border-slate-800 bg-amber-100 px-3 py-1.5 font-black">
          ★ {average(rows)} / 5 <span className="text-xs font-semibold">· {rows.length} đánh giá</span>
        </span>}
      </div>
      {loading ? <p role="status" className="mt-4">Đang tải đánh giá…</p> : failed ? (
        <p role="alert" className="mt-4 text-sm">Chưa tải được đánh giá. <button onClick={reload} className="font-bold underline">Thử lại</button></p>
      ) : <>
        {!rows.length && <p className="mt-2 text-sm text-slate-600">Chưa có đánh giá. Bạn thích món nào nhất ở đây?</p>}
        {user ? (
          <ReviewEditor key={user.id} userId={user.id} own={own} placeId={placeId} change={state.change} />
        ) : (
          <button type="button" className={actionClass + " mt-4 bg-rose-100"} onClick={() => openAuthModal("login")}>Đăng nhập để đánh giá</button>
        )}
        {own && <Reply message={state.replies[own.id]} />}
        {rows.length > (own ? 1 : 0) && <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold">Nhận xét khác ({visible.length})</h3>
            <select aria-label="Lọc theo số sao" value={filter} onChange={e => { setFilter(Number(e.target.value)); setLimit(5) }}
              className="rounded-lg border border-slate-300 bg-white p-2 text-xs font-bold">
              <option value={0}>Tất cả số sao</option>
              {[5,4,3,2,1].map(n => <option key={n} value={n}>{n} sao</option>)}
            </select>
          </div>
          {!visible.length && <p className="mt-3 text-sm">Chưa có nhận xét ở mức sao này.</p>}
          {visible.slice(0, limit).map(row => <article key={row.id} className="mt-3 border-t border-slate-200 pt-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="break-all">{row.author_name}</strong>
              <span className="font-black text-amber-800">{row.rating} ★</span>
              <time dateTime={row.created_at} className="ml-auto text-xs text-slate-500">{new Date(row.created_at).toLocaleDateString("vi-VN")}</time>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{row.comment}</p>
            <Reply message={state.replies[row.id]} />
          </article>)}
          {visible.length > limit && <button type="button" className={actionClass + " mt-4"} onClick={() => setLimit(n => n + 5)}>Xem thêm nhận xét</button>}
        </>}
      </>}
    </section>
  )
}

function ReviewEditor({ own, placeId, userId, change }: {
  own?: ReviewRow; placeId: string; userId: string; change: Reviews["change"]
}) {
  const [editing, setEditing] = useState(false)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState("")
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")

  async function submit(remove = false) {
    if (busy || (remove && !window.confirm("Xóa đánh giá của bạn tại quán này?"))) return
    setBusy(true)
    setNotice("")
    setError("")
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user.id !== userId) throw new Error("Hãy đăng nhập lại để đánh giá.")
      const res = await fetch("/api/reviews", {
        method: remove ? "DELETE" : own ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ placeId, id: own?.id, rating, comment }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || "Không thể lưu đánh giá."); return }
      change(data.review, remove)
      setRating(0)
      setComment("")
      setEditing(false)
      setNotice(remove ? "Đã xóa đánh giá." : "Đã lưu đánh giá của bạn.")
    } catch {
      setError("Chưa lưu được đánh giá. Hãy kiểm tra kết nối và phiên đăng nhập.")
    } finally {
      setBusy(false)
    }
  }

  return <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/60 p-4 text-sm">
    <h3 className="font-black">Đánh giá của bạn</h3>
    {own && !editing ? <>
      <p className="mt-2 font-bold text-amber-800">{own.rating} ★ · {descriptions[own.rating]}</p>
      <p className="my-3 whitespace-pre-wrap break-words">{own.comment}</p>
      <div className="flex gap-3">
        <button className={actionClass + " bg-white"} disabled={busy} onClick={() => {
          setNotice(""); setError(""); setRating(own.rating); setComment(own.comment); setEditing(true)
        }}>Chỉnh sửa</button>
        <button className="px-2 text-xs font-bold text-rose-800" disabled={busy} onClick={() => submit(true)}>Xóa đánh giá</button>
      </div>
    </> : <form onSubmit={e => { e.preventDefault(); void submit() }}>
      <fieldset disabled={busy} className="mt-2 flex flex-wrap items-center gap-2">
        <legend className="sr-only">Chọn số sao</legend>
        <div className="flex">
          {[1,2,3,4,5].map(n => <label key={n} className="cursor-pointer">
            <input type="radio" name="rating" className="peer sr-only" aria-label={n + " sao"} checked={rating === n}
              onChange={() => setRating(n)} required />
            <span aria-hidden="true" className={"block rounded px-1 text-3xl peer-focus-visible:ring-2 " + (rating >= n ? "text-amber-600" : "text-slate-400")}>{rating >= n ? "★" : "☆"}</span>
          </label>)}
        </div>
        <span className="text-xs font-bold">{descriptions[rating]}</span>
      </fieldset>
      <textarea className="mt-3 block w-full rounded-lg border border-slate-500 bg-white p-3"
        rows={3} aria-label="Nhận xét của bạn" placeholder="Chia sẻ về món ăn, giá cả hoặc cách phục vụ…"
        maxLength={1000} required value={comment} onChange={e => setComment(e.target.value)} disabled={busy} />
      <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
        <span className="mr-auto text-xs text-slate-600">{comment.length}/1000</span>
        {editing && <button type="button" disabled={busy} onClick={() => { setEditing(false); setError("") }}>Hủy</button>}
        <button type="submit" className={actionClass + " bg-rose-600 text-white"} disabled={busy || !rating || !comment.trim()}>
          {busy ? "Đang lưu…" : editing ? "Lưu thay đổi" : "Gửi đánh giá"}
        </button>
      </div>
    </form>}
    {notice && <p role="status" className="mt-2 text-xs font-bold text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="mt-2 text-xs font-bold text-rose-800">{error}</p>}
  </div>
}

function Reply({message}: {message?:string}) {
  if (!message) return null
  return <div className="mt-3 rounded-lg border-l-4 border-emerald-700 bg-emerald-50 p-3 text-sm">
    <strong>Phản hồi từ HYUN</strong>
    <p className="mt-1 whitespace-pre-wrap break-words">{message}</p>
  </div>
}

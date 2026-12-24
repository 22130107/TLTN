"use client"

import { useEffect, useState } from "react"
import MainHeader from "@/components/navigation/MainHeader"
import { useAuth } from "@/contexts/AuthContext"
import { api } from "@/lib/admin/client"
import { states, type Feedback } from "@/lib/admin/model"
import { supabase } from "@/lib/supabase/client"

export default function FeedbackPage() {
  const { user, isLoading, openAuthModal } = useAuth()
  return (
    <div className="min-h-screen bg-[#fdefdf] pb-24 text-slate-900">
      <MainHeader />
      <main className="mx-auto max-w-5xl px-4 py-10">
        <h1 className="mb-2 text-3xl font-black">Góp ý và hỗ trợ</h1>
        <p className="mb-7 text-sm">
          Trao đổi riêng với quản trị viên HYUN về lịch hẹn hoặc trải nghiệm của
          bạn.
        </p>
        {isLoading ? (
          "Đang tải…"
        ) : user ? (
          <Inbox key={user.id} userId={user.id} />
        ) : (
          <button
            className="rounded-xl bg-rose-700 px-5 py-3 font-bold text-white"
            onClick={() => openAuthModal("login")}
          >
            Đăng nhập để gửi góp ý
          </button>
        )}
      </main>
    </div>
  )
}

function Inbox({ userId }: { userId: string }) {
  const [rows, setRows] = useState<Feedback[]>([])
  const [options, setOptions] = useState<{ id: string; label: string }[]>([])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [version, reload] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    setError("")
    api<{ items: Feedback[] }>("feedback", "GET", undefined, abort.signal)
      .then((r) => {
        if (!abort.signal.aborted) setRows(r.items)
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setError("Chưa tải được hộp thư hỗ trợ. Vui lòng thử lại sau.")
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false)
      })
    void supabase
      .from("schedules")
      .select("id,scheduled_date,time_slot,places(name)")
      .eq("user_id", userId)
      .order("scheduled_date", { ascending: false })
      .then(({ data }) => {
        if (data && !abort.signal.aborted)
          setOptions(
            data.map((r) => ({
              id: r.id,
              label: [r.places?.name, r.scheduled_date, r.time_slot].join(
                " · ",
              ),
            })),
          )
      })
    return () => abort.abort()
  }, [userId, version])

  const panel =
    "rounded-2xl border border-slate-800 bg-white p-5 shadow-[3px_3px_0_#1E293B]"
  const input =
    "mt-1 mb-4 block w-full rounded-xl border border-slate-300 p-3 font-normal"
  return (
    <div className="grid items-start gap-6 text-sm md:grid-cols-2">
      <form
        className={panel + " font-bold"}
        onSubmit={async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          setBusy(true)
          setError("")
          try {
            const { item } = await api<{ item: Feedback }>(
              "feedback",
              "POST",
              Object.fromEntries(new FormData(form)),
            )
            setRows((prev) => [item, ...prev])
            form.reset()
          } catch {
            setError(
              "Chưa gửi được góp ý. Nội dung vẫn được giữ để bạn thử lại.",
            )
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          Tiêu đề
          <input
            className={input}
            name="subject"
            maxLength={150}
            required
            pattern=".*\S.*"
          />
        </label>
        <label>
          Lịch hẹn liên quan
          <select name="schedule_id" className={input}>
            <option value="">Góp ý chung</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nội dung
          <textarea
            className={input}
            name="message"
            rows={5}
            required
            maxLength={2000}
          />
        </label>
        <button
          disabled={busy || loading}
          className="rounded-xl bg-rose-700 px-5 py-3 text-white disabled:opacity-50"
        >
          {busy ? "Đang gửi…" : "Gửi góp ý"}
        </button>
      </form>
      <section className={panel} aria-live="polite">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-black">Hộp thư của bạn</h2>
          <button
            className="font-bold underline"
            disabled={busy || loading}
            onClick={() => reload((v) => v + 1)}
          >
            Làm mới
          </button>
        </div>
        {error && (
          <p role="alert" className="text-rose-800">
            {error}
          </p>
        )}
        {loading
          ? "Đang tải…"
          : !error &&
            !rows.length &&
            "Các góp ý và câu trả lời sẽ xuất hiện ở đây."}
        {rows.map((row) => (
          <article
            className="break-words border-t border-slate-200 py-4"
            key={row.id}
          >
            <p className="mb-2 text-xs font-bold text-rose-700">
              {states[row.status]} ·{" "}
              {new Date(row.created_at).toLocaleDateString("vi-VN")}
            </p>
            <h3 className="font-black">{row.subject}</h3>
            <p className="mt-2 whitespace-pre-wrap">{row.message}</p>
            {row.reply && (
              <div className="mt-3 rounded-lg bg-emerald-50 p-3">
                <b>HYUN trả lời</b>
                <p className="mt-1 whitespace-pre-wrap">{row.reply}</p>
              </div>
            )}
          </article>
        ))}
      </section>
    </div>
  )
}

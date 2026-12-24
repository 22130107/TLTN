"use client"

import { useState, useEffect } from "react"
import { localDate } from "@/services/tourSchedule"
import { useAuth } from "@/contexts/AuthContext"
import { createScheduleInDb } from "@/services/scheduleClientService"
import {
  getUserItineraries,
  createItinerary,
} from "@/services/itineraryClientService"
import type { Itinerary } from "@/types/profile"
import type { PlaceDetailModel } from "@/types/placeDetail"

export interface AddToScheduleModalProps {
  isOpen: boolean
  onClose: () => void
  place: PlaceDetailModel
  onSuccess: (scheduleId: string) => void
}

const TIME_SLOT_OPTIONS = [
  { value: "07:30 - 09:00", label: "07:30 - 09:00 (Điểm tâm sáng)" },
  { value: "09:30 - 11:30", label: "09:30 - 11:30 (Cà phê / Brunch)" },
  { value: "11:30 - 13:30", label: "11:30 - 13:30 (Bữa trưa)" },
  { value: "15:00 - 17:00", label: "15:00 - 17:00 (Trà chiều / Ăn vặt)" },
  { value: "18:00 - 20:00", label: "18:00 - 20:00 (Bữa tối)" },
  { value: "20:00 - 22:30", label: "20:00 - 22:30 (Ăn đêm / Tụ họp)" },
]

const PARTY_SIZES = [1, 2, 3, 4, 6, 8]

export default function AddToScheduleModal({
  isOpen,
  onClose,
  place,
  onSuccess,
}: AddToScheduleModalProps) {
  const { user, openAuthModal } = useAuth()

  const [itineraries, setItineraries] = useState<Itinerary[]>([])
  const [isLoadingItineraries, setIsLoadingItineraries] = useState(false)
  const [selectedItineraryId, setSelectedItineraryId] = useState("")

  const [isCreatingNew, setIsCreatingNew] = useState(false)
  const [newItineraryTitle, setNewItineraryTitle] = useState("")

  const [scheduledDate, setScheduledDate] = useState(() => {
    return localDate()
  })
  const [timeSlot, setTimeSlot] = useState("18:00 - 20:00")
  const [partySize, setPartySize] = useState(2)
  const [notes, setNotes] = useState("")

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")

  // Khi modal mở, khởi tạo lại form và fetch danh sách lịch trình
  useEffect(() => {
    if (!isOpen) return

    const today = localDate()
    setScheduledDate(today)
    setTimeSlot("18:00 - 20:00")
    setPartySize(2)
    setNotes("")
    setIsCreatingNew(false)
    setSelectedItineraryId("")
    setItineraries([])
    setNewItineraryTitle("")
    setErrorMsg("")

    if (!user?.id) return

    let isMounted = true
    setIsLoadingItineraries(true)

    getUserItineraries(user.id)
      .then((data) => {
        if (!isMounted) return
        setItineraries(data)
        if (data.length > 0) {
          const defaultItin = data.find((i) => i.isDefault) || data[0]
          setSelectedItineraryId(defaultItin.id)
        } else {
          // Nếu chưa có lịch trình nào, chuyển sang chế độ tạo mới
          setIsCreatingNew(true)
        }
      })
      .catch(() => {
        if (isMounted) setErrorMsg("Không tải được lịch trình. Vui lòng mở lại để thử lại.")
      })
      .finally(() => {
        if (isMounted) {
          setIsLoadingItineraries(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [isOpen, user?.id])

  // Lắng nghe phím Escape để đóng modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isSubmitting) {
        onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, isSubmitting, onClose])

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg("")

    if (!user) {
      openAuthModal("login")
      return
    }

    let targetItineraryId = selectedItineraryId

    // Nếu người dùng chọn tạo lịch trình mới
    if (isCreatingNew) {
      const trimmedTitle = newItineraryTitle.trim()
      if (!trimmedTitle) {
        setErrorMsg("Vui lòng nhập tên cho lịch trình mới!")
        return
      }

      try {
        setIsSubmitting(true)
        const createRes = await createItinerary({
          userId: user.id,
          title: trimmedTitle,
        })

        if (!createRes.success || !createRes.data) {
          setErrorMsg(
            createRes.error || "Không thể tạo lịch trình mới, vui lòng thử lại!",
          )
          setIsSubmitting(false)
          return
        }

        targetItineraryId = createRes.data.id
      } catch (err) {
        const error = err as Error
        setErrorMsg(error?.message || "Đã xảy ra lỗi khi tạo lịch trình mới!")
        setIsSubmitting(false)
        return
      }
    }

    if (!targetItineraryId) {
      setErrorMsg("Vui lòng chọn hoặc tạo một lịch trình để tiếp tục!")
      return
    }

    try {
      setIsSubmitting(true)
      const res = await createScheduleInDb({
        userId: user.id,
        placeId: place.id,
        itineraryId: targetItineraryId,
        scheduledDate,
        timeSlot,
        partySize,
        notes: notes.trim() || undefined,
      })

      if (res.success && res.id) {
        onSuccess(res.id)
        onClose()
      } else {
        setErrorMsg(
          res.error || "Không thể lưu vào lịch trình, vui lòng thử lại!",
        )
      }
    } catch (err) {
      const error = err as Error
      setErrorMsg(error?.message || "Đã có lỗi xảy ra khi lưu lịch trình!")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#1E293B]/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-lg rounded-2xl border-2 border-[#1E293B] bg-white p-6 sm:p-7 shadow-[4px_4px_0px_#1E293B] z-10 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1E293B]/10 pb-4 mb-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-rose-50 border-2 border-[#1E293B] text-[#FF5376] shadow-[2px_2px_0px_#1E293B]">
              <svg
                className="size-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </span>
            <div>
              <h3 className="text-base sm:text-lg font-black text-[#1E293B] tracking-tight">
                Thêm Vào Lịch Trình
              </h3>
              <p className="text-xs font-semibold text-slate-500">
                Lên lịch hẹn và lưu quán vào hành trình khám phá ẩm thực
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-full border-2 border-[#1E293B] bg-slate-100 text-[#1E293B] hover:bg-rose-50 hover:text-[#FF5376] transition-colors cursor-pointer"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        {/* Place Summary Badge Card */}
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-[#1E293B] bg-[#FFF5EF] p-3 shadow-[1.5px_1.5px_0px_#1E293B]">
          {place.image ? (
            <img
              src={place.image}
              alt={place.name}
              className="size-12 shrink-0 rounded-lg border border-[#1E293B] object-cover shadow-[1px_1px_0px_#1E293B]"
            />
          ) : (
            <div className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-[#1E293B] bg-white text-xl shadow-[1px_1px_0px_#1E293B]">
              🥢
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-black text-[#1E293B] truncate">
                {place.name}
              </span>
              {place.categoryBadge && (
                <span className="rounded-full bg-white border border-[#1E293B] px-2 py-0.5 text-[10px] font-black text-[#1E293B] shadow-[0.5px_0.5px_0px_#1E293B]">
                  {place.categoryBadge}
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-slate-600 truncate mt-0.5">
              📍 {place.address}
            </p>
          </div>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="mb-4 rounded-xl border-2 border-rose-500 bg-rose-50 p-3 text-xs font-bold text-rose-700 animate-fade-in">
            {errorMsg}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Lịch trình */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-black text-[#1E293B] uppercase tracking-wider">
                Chọn Lịch Trình <span className="text-rose-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setIsCreatingNew(!isCreatingNew)
                  setErrorMsg("")
                }}
                className="text-xs font-black text-[#FF5376] hover:underline cursor-pointer flex items-center gap-1"
              >
                {isCreatingNew
                  ? "← Chọn lịch trình có sẵn"
                  : "+ Tạo lịch trình mới"}
              </button>
            </div>

            {isCreatingNew ? (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={newItineraryTitle}
                  onChange={(e) => setNewItineraryTitle(e.target.value)}
                  placeholder="Nhập tên lịch trình mới (ví dụ: Food Tour Cuối Tuần...)"
                  className="w-full rounded-xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2.5 text-sm font-bold text-[#1E293B] shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376]"
                  autoFocus
                />
                <p className="text-[11px] font-semibold text-slate-500">
                  💡 Lịch trình mới sẽ được tự động tạo và lưu vào danh sách của
                  bạn.
                </p>
              </div>
            ) : isLoadingItineraries ? (
              <div className="flex items-center justify-center py-2.5 rounded-xl border-2 border-[#1E293B] bg-slate-50 text-xs font-bold text-slate-500">
                <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent mr-2" />
                Đang tải danh sách lịch trình...
              </div>
            ) : itineraries.length > 0 ? (
              <select
                value={selectedItineraryId}
                onChange={(e) => {
                  if (e.target.value === "__create_new__") {
                    setIsCreatingNew(true)
                  } else {
                    setSelectedItineraryId(e.target.value)
                  }
                }}
                className="w-full rounded-xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2.5 text-sm font-bold text-[#1E293B] shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376] cursor-pointer"
              >
                {itineraries.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.title} {it.isDefault ? "(Mặc định)" : ""}
                  </option>
                ))}
                <option value="__create_new__">+ Tạo lịch trình mới...</option>
              </select>
            ) : (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={newItineraryTitle}
                  onChange={(e) => setNewItineraryTitle(e.target.value)}
                  placeholder="Nhập tên lịch trình mới..."
                  className="w-full rounded-xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2.5 text-sm font-bold text-[#1E293B] shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376]"
                />
              </div>
            )}
          </div>

          {/* Ngày hẹn & Khung giờ */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-[#1E293B] uppercase tracking-wider mb-1.5">
                Ngày hẹn <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full rounded-xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2 text-sm font-bold text-[#1E293B] shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-black text-[#1E293B] uppercase tracking-wider mb-1.5">
                Khung giờ <span className="text-rose-500">*</span>
              </label>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="w-full rounded-xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2 text-sm font-bold text-[#1E293B] shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376] cursor-pointer"
              >
                {TIME_SLOT_OPTIONS.map((slot) => (
                  <option key={slot.value} value={slot.value}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Số lượng khách */}
          <div>
            <label className="block text-xs font-black text-[#1E293B] uppercase tracking-wider mb-1.5">
              Số lượng người (khách) <span className="text-rose-500">*</span>
            </label>
            <div className="flex items-center gap-2">
              {PARTY_SIZES.map((size) => (
                <button
                  type="button"
                  key={size}
                  onClick={() => setPartySize(size)}
                  className={`flex-1 rounded-xl border-2 border-[#1E293B] py-1.5 text-xs font-black transition-all cursor-pointer ${
                    partySize === size
                      ? "bg-[#FF5376] text-white shadow-[2px_2px_0px_#1E293B]"
                      : "bg-[#FFF5EF] text-[#1E293B] hover:bg-white"
                  }`}
                >
                  {size} {size === 8 ? "+" : ""}
                </button>
              ))}
            </div>
          </div>

          {/* Ghi chú */}
          <div>
            <label className="block text-xs font-black text-[#1E293B] uppercase tracking-wider mb-1.5">
              Ghi chú thêm (Tùy chọn)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ví dụ: Đặt bàn ngoài trời, ít cay, không hành tây..."
              className="w-full rounded-xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2 text-sm font-bold text-[#1E293B] shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376] placeholder:text-slate-400 placeholder:font-normal"
            />
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#1E293B]/10">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border-2 border-[#1E293B] bg-slate-100 px-4 py-2.5 text-xs sm:text-sm font-black text-[#1E293B] hover:bg-slate-200 transition-all cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 rounded-xl border-2 border-[#1E293B] bg-[#FF5376] px-5 py-2.5 text-xs sm:text-sm font-black text-white shadow-[2px_2px_0px_#1E293B] hover:shadow-[3px_3px_0px_#1E293B] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <span className="inline-block size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <svg
                    className="size-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2.5"
                      d="M12 4v16m8-8H4"
                    />
                  </svg>
                  <span>Lưu Vào Lịch Trình</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

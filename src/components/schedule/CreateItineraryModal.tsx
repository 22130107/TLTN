"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { createItinerary } from "@/services/itineraryClientService"
import type { Itinerary } from "@/types/profile"

export interface CreateItineraryModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (newItinerary: Itinerary) => void
}

export default function CreateItineraryModal({
  isOpen,
  onClose,
  onSuccess,
}: CreateItineraryModalProps) {
  const { user, openAuthModal } = useAuth()

  const [title, setTitle] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [description, setDescription] = useState("")
  const [isDefault, setIsDefault] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")

  useEffect(() => {
    if (isOpen) {
      setTitle("")
      setStartDate("")
      setEndDate("")
      setDescription("")
      setIsDefault(false)
      setErrorMsg("")
    }
  }, [isOpen])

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

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setErrorMsg("Vui lòng nhập tên lịch trình")
      return
    }

    if (startDate && endDate && startDate > endDate) {
      setErrorMsg("Ngày kết thúc không thể trước ngày bắt đầu")
      return
    }

    try {
      setIsSubmitting(true)
      const res = await createItinerary({
        userId: user.id,
        title: trimmedTitle,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        description: description.trim() || undefined,
        isDefault,
      })

      if (!res.success || !res.data) {
        throw new Error(res.error || "Không thể tạo lịch trình, vui lòng thử lại!")
      }

      onSuccess(res.data)
      onClose()
    } catch (err: unknown) {
      const error = err as Error
      setErrorMsg(error?.message || "Không thể tạo lịch trình, vui lòng thử lại!")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#1E293B]/60 backdrop-blur-xs transition-opacity"
        onClick={() => {
          if (!isSubmitting) onClose()
        }}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-lg rounded-2xl border-2 border-[#1E293B] bg-white p-6 sm:p-7 shadow-[4px_4px_0px_#1E293B] z-10 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E8DDD1] pb-4 mb-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#FFF5EF] border-2 border-[#1E293B] text-[#FF5376] shadow-[2px_2px_0px_#1E293B]">
              <svg
                className="size-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
            </span>
            <div>
              <h3 className="text-base sm:text-lg font-black text-[#1E293B] tracking-tight">
                Tạo Lịch Trình Mới
              </h3>
              <p className="text-xs font-semibold text-slate-500">
                Thêm danh mục hành trình ẩm thực riêng biệt của bạn
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex size-8 items-center justify-center rounded-full border-2 border-[#1E293B] bg-slate-100 text-[#1E293B] hover:bg-rose-50 hover:text-[#FF5376] transition-colors cursor-pointer disabled:opacity-50"
            title="Đóng"
          >
            ✕
          </button>
        </div>

        {/* Not Logged In Alert */}
        {!user && (
          <div className="mb-5 rounded-2xl border-2 border-[#1E293B] bg-amber-50 p-4 shadow-[2px_2px_0px_#1E293B]">
            <p className="text-xs font-bold text-amber-900">
              ⚠️ Bạn chưa đăng nhập. Vui lòng đăng nhập để lưu lịch trình vào tài
              khoản cá nhân.
            </p>
            <button
              type="button"
              onClick={() => openAuthModal("login")}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl border-2 border-[#1E293B] bg-[#FF5376] px-3.5 py-1.5 text-xs font-black text-white shadow-[2px_2px_0px_#1E293B] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all cursor-pointer"
            >
              Đăng nhập ngay →
            </button>
          </div>
        )}

        {/* Error Alert */}
        {errorMsg && (
          <div className="mb-4 rounded-xl border-2 border-rose-500 bg-rose-50 p-3 text-xs font-bold text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Tên lịch trình */}
          <div>
            <label className="block text-xs font-black text-[#1E293B] uppercase tracking-wider mb-1.5">
              Tên lịch trình <span className="text-[#FF5376]">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Food Tour Quận 1 cuối tuần, Khám phá Chợ Lớn..."
              className="w-full rounded-2xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2.5 text-sm font-bold text-[#1E293B] placeholder-slate-400 shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376]"
              required
              disabled={isSubmitting}
            />
          </div>

          {/* Ngày bắt đầu & Ngày kết thúc */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-[#1E293B] uppercase tracking-wider mb-1.5">
                Ngày bắt đầu
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-2xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2 text-sm font-bold text-[#1E293B] shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376]"
              />
            </div>

            <div>
              <label className="block text-xs font-black text-[#1E293B] uppercase tracking-wider mb-1.5">
                Ngày kết thúc
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-2xl border-2 border-[#1E293B] bg-[#FFFDFC] px-3.5 py-2 text-sm font-bold text-[#1E293B] shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376]"
              />
            </div>
          </div>

          {/* Mô tả */}
          <div>
            <label className="block text-xs font-black text-[#1E293B] uppercase tracking-wider mb-1.5">
              Mô tả lịch trình
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú về kế hoạch, phong cách ẩm thực hoặc những quán nhất định phải ghé..."
              disabled={isSubmitting}
              className="w-full rounded-2xl border-2 border-[#1E293B] bg-[#FFFDFC] p-3 text-xs sm:text-sm font-medium text-[#1E293B] placeholder-slate-400 shadow-[2px_2px_0px_#1E293B] focus:outline-none focus:ring-2 focus:ring-[#FF5376]"
            />
          </div>

          {/* Checkbox Đặt làm mặc định */}
          <label className="flex items-start gap-3 p-3 rounded-2xl border-2 border-[#1E293B] bg-[#FFF5EF] shadow-[2px_2px_0px_#1E293B] cursor-pointer hover:bg-rose-50 transition-colors">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              disabled={isSubmitting}
              className="mt-0.5 size-4.5 rounded border-2 border-[#1E293B] text-[#FF5376] focus:ring-[#FF5376] cursor-pointer accent-[#FF5376]"
            />
            <div className="select-none text-left">
              <span className="block text-xs font-black text-[#1E293B]">
                Đặt làm lịch trình mặc định
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Tự động chọn lịch trình này mỗi khi truy cập trang Lịch trình
              </span>
            </div>
          </label>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-[#E8DDD1]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-2xl border-2 border-[#1E293B] bg-slate-100 px-4 py-2 text-xs sm:text-sm font-black text-[#1E293B] shadow-[2px_2px_0px_#1E293B] hover:bg-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#1E293B] bg-[#FF5376] px-5 py-2 text-xs sm:text-sm font-black text-white shadow-[3px_3px_0px_#1E293B] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Đang tạo...</span>
                </>
              ) : (
                <>
                  <span>+</span>
                  <span>Tạo Lịch Trình</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

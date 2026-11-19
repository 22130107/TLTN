"use client"

import React from "react"
import type { Itinerary } from "@/types/profile"

export interface ItinerarySelectorBarProps {
  itineraries: Itinerary[]
  activeItineraryId: string | null
  onSelectItinerary: (id: string) => void
  onOpenCreateModal: () => void
  onOpenEditModal: (itinerary: Itinerary) => void
}

function formatDateRange(startDate?: string, endDate?: string): string | null {
  if (!startDate && !endDate) return null
  try {
    const formatPart = (d: string) => {
      const parts = d.split("-")
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}`
      }
      return d
    }
    if (startDate && endDate) {
      if (startDate === endDate) return formatPart(startDate)
      return `${formatPart(startDate)} - ${formatPart(endDate)}`
    }
    if (startDate) return `Từ ${formatPart(startDate)}`
    if (endDate) return `Đến ${formatPart(endDate)}`
  } catch {
    return null
  }
  return null
}

export default function ItinerarySelectorBar({
  itineraries,
  activeItineraryId,
  onSelectItinerary,
  onOpenCreateModal,
  onOpenEditModal,
}: ItinerarySelectorBarProps) {
  return (
    <div className="flex items-center gap-2.5 overflow-x-auto py-1 px-0.5 no-scrollbar sm:flex-wrap">
      {itineraries.map((itinerary) => {
        const isActive = itinerary.id === activeItineraryId
        const dateHint = formatDateRange(itinerary.startDate, itinerary.endDate)
        const count = itinerary.itemsCount ?? 0

        return (
          <div
            key={itinerary.id}
            role="button"
            tabIndex={0}
            onClick={() => onSelectItinerary(itinerary.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onSelectItinerary(itinerary.id)
              }
            }}
            className={`group relative flex items-center gap-2 rounded-2xl border-2 border-[#1E293B] px-3.5 py-2 text-xs sm:text-sm font-bold transition-all duration-150 cursor-pointer select-none shrink-0 ${
              isActive
                ? "bg-[#FF5376] text-white shadow-[2px_2px_0px_#1E293B] translate-y-[-1px]"
                : "bg-white text-[#1E293B] shadow-[2px_2px_0px_#1E293B] hover:bg-[#FFF5EF]"
            }`}
          >
            {/* Title & Info */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="font-extrabold tracking-tight">
                {itinerary.title}
              </span>

              {itinerary.isDefault && (
                <span
                  title="Lịch trình mặc định"
                  className={`text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded border border-[#1E293B] ${
                    isActive
                      ? "bg-amber-300 text-[#1E293B]"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  Mặc định
                </span>
              )}

              {dateHint && (
                <span
                  className={`text-[11px] font-semibold hidden md:inline-block ${
                    isActive ? "text-rose-100" : "text-slate-500"
                  }`}
                >
                  • {dateHint}
                </span>
              )}
            </div>

            {/* Item Count Badge */}
            <span
              className={`inline-flex items-center justify-center rounded-full border border-[#1E293B] px-2 py-0.2 text-[10.5px] font-extrabold ${
                isActive
                  ? "bg-white text-[#FF5376]"
                  : "bg-rose-50 text-[#1E293B]"
              }`}
            >
              {count} điểm
            </span>

            {/* Settings / Edit Button for active itinerary */}
            {isActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenEditModal(itinerary)
                }}
                className="flex size-6 items-center justify-center rounded-full border border-[#1E293B] bg-white text-[#1E293B] hover:bg-rose-100 transition-colors ml-0.5 shadow-[1px_1px_0px_#1E293B] cursor-pointer"
                title="Cài đặt / Sửa lịch trình"
                aria-label="Cài đặt lịch trình"
              >
                <svg
                  className="size-3"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              </button>
            )}
          </div>
        )
      })}

      {/* "+ Tạo Lịch Trình" button */}
      <button
        type="button"
        onClick={onOpenCreateModal}
        className="flex items-center gap-1.5 rounded-2xl border-2 border-dashed border-[#1E293B] bg-[#FFF5EF] px-3.5 py-2 text-xs sm:text-sm font-extrabold text-[#1E293B] hover:bg-white hover:border-solid hover:shadow-[2px_2px_0px_#1E293B] transition-all cursor-pointer shrink-0"
      >
        <span className="text-base font-black leading-none text-[#FF5376]">+</span>
        <span>Tạo Lịch Trình</span>
      </button>
    </div>
  )
}

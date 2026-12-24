"use client"

import { useState, useEffect, useCallback } from "react"
import Image from "next/image"

interface ArticleGalleryProps {
  images: string[]
  title: string
  coverImage?: string
}

export default function ArticleGallery({
  images,
  title,
  coverImage,
}: ArticleGalleryProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const uniqueImages = Array.from(
    new Set(images.map((u) => u.trim()).filter(Boolean)),
  )

  // Only show gallery section if there is more than 1 image or at least 1 image different from coverImage
  const hasMultipleOrExtra =
    uniqueImages.length > 1 ||
    (uniqueImages.length === 1 && uniqueImages[0] !== coverImage)

  const handleClose = useCallback(() => setActiveIndex(null), [])

  const handlePrev = useCallback(() => {
    setActiveIndex((prev) =>
      prev === null
        ? null
        : (prev - 1 + uniqueImages.length) % uniqueImages.length,
    )
  }, [uniqueImages.length])

  const handleNext = useCallback(() => {
    setActiveIndex((prev) =>
      prev === null ? null : (prev + 1) % uniqueImages.length,
    )
  }, [uniqueImages.length])

  useEffect(() => {
    if (activeIndex === null) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose()
      else if (e.key === "ArrowLeft") handlePrev()
      else if (e.key === "ArrowRight") handleNext()
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [activeIndex, handleClose, handlePrev, handleNext])

  if (!hasMultipleOrExtra) return null

  return (
    <section className="rounded-3xl border-2 border-[#1E293B] bg-white p-6 sm:p-8 shadow-[4px_4px_0px_#1E293B]">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-xl border-2 border-[#1E293B] bg-[#FFF5EF] text-base shadow-[1.5px_1.5px_0px_#1E293B]">
            🖼️
          </span>
          <h3 className="font-black text-[#1E293B] text-base sm:text-lg">
            Bộ Sưu Tập Hình Ảnh ({uniqueImages.length})
          </h3>
        </div>
        <span className="text-xs font-bold text-slate-500">
          Nhấp vào ảnh để phóng to
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        {uniqueImages.map((imgUrl, idx) => (
          <button
            key={imgUrl}
            type="button"
            onClick={() => setActiveIndex(idx)}
            className="group relative aspect-[4/3] overflow-hidden rounded-2xl border-2 border-[#1E293B] bg-slate-100 shadow-[2.5px_2.5px_0px_#1E293B] hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#1E293B] transition-all cursor-pointer"
          >
            <Image
              src={imgUrl}
              alt={`${title} - Ảnh ${idx + 1}`}
              fill
              unoptimized
              sizes="(max-width: 640px) 50vw, 33vw"
              className="object-cover transition-transform duration-300 group-hover:scale-105"
            />
            {imgUrl === coverImage && (
              <span className="absolute top-2 left-2 rounded-lg border border-[#1E293B] bg-[#FFE4E8] px-2 py-0.5 text-[10px] font-black text-[#E55067] shadow-[1px_1px_0px_#1E293B]">
                Ảnh bìa
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Lightbox Modal */}
      {activeIndex !== null && uniqueImages[activeIndex] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E293B]/85 backdrop-blur-xs p-4 sm:p-6"
          onClick={handleClose}
        >
          <div
            className="relative w-full max-w-4xl flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleClose}
              aria-label="Đóng ảnh"
              className="absolute -top-3 -right-1 sm:top-3 sm:right-3 z-20 flex size-9 items-center justify-center rounded-full border-2 border-[#1E293B] bg-white text-sm font-black text-[#1E293B] shadow-[2px_2px_0px_#1E293B] hover:bg-[#FF5376] hover:text-white transition-all cursor-pointer"
            >
              ✕
            </button>

            <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] overflow-hidden rounded-3xl border-2 border-[#1E293B] bg-black shadow-[6px_6px_0px_#1E293B]">
              <img
                src={uniqueImages[activeIndex]}
                alt={`${title} - Ảnh ${activeIndex + 1}`}
                className="h-full w-full object-contain"
              />
            </div>

            {uniqueImages.length > 1 && (
              <div className="mt-4 flex items-center gap-3">
                <button
                  type="button"
                  onClick={handlePrev}
                  className="rounded-xl border-2 border-[#1E293B] bg-white px-4 py-2 text-xs font-black text-[#1E293B] shadow-[2px_2px_0px_#1E293B] hover:bg-[#FFF5EF] active:translate-y-0.5 transition-all cursor-pointer"
                >
                  ◀ Trước
                </button>
                <span className="rounded-xl border-2 border-[#1E293B] bg-[#FFF8F5] px-3.5 py-2 text-xs font-black text-[#1E293B]">
                  {activeIndex + 1} / {uniqueImages.length}
                </span>
                <button
                  type="button"
                  onClick={handleNext}
                  className="rounded-xl border-2 border-[#1E293B] bg-white px-4 py-2 text-xs font-black text-[#1E293B] shadow-[2px_2px_0px_#1E293B] hover:bg-[#FFF5EF] active:translate-y-0.5 transition-all cursor-pointer"
                >
                  Sau ▶
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

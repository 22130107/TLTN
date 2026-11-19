"use client"

export interface ExplorePaginationProps {
  currentPage: number
  totalPages: number
  onPageChange: (page: number) => void
  className?: string
}

function getPageNumbers(currentPage: number, totalPages: number): (number | "...")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, "...", totalPages]
  }
  if (currentPage >= totalPages - 3) {
    return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
  }
  return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages]
}

export default function ExplorePagination({
  currentPage = 1,
  totalPages = 1,
  onPageChange,
  className = "",
}: ExplorePaginationProps) {
  if (totalPages <= 1) {
    return null
  }

  const pages = getPageNumbers(currentPage, totalPages)

  return (
    <nav
      aria-label="Phân trang quán ăn"
      className={`flex items-center justify-center gap-1.5 sm:gap-2 pt-8 sm:pt-10 ${className}`}
    >
      {/* Prev Button */}
      <button
        type="button"
        disabled={currentPage <= 1}
        onClick={() => onPageChange(Math.max(currentPage - 1, 1))}
        aria-label="Trang trước"
        className={`flex size-8.5 items-center justify-center rounded-lg border border-[#1E293B] text-xs font-bold transition-all sm:size-9 sm:text-sm ${
          currentPage <= 1
            ? "opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-300"
            : "bg-white text-[#1E293B] shadow-[1.5px_1.5px_0px_#1E293B] hover:bg-[#FFF5EF] hover:text-[#FF5C77] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none cursor-pointer"
        }`}
      >
        ←
      </button>

      {/* Page Numbers */}
      {pages.map((p, idx) => {
        if (p === "...") {
          return (
            <span
              key={`ellipsis-${idx}`}
              className="px-1 text-xs sm:text-sm font-bold text-[#1E293B]"
            >
              ...
            </span>
          )
        }

        const isActive = p === currentPage
        return (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            aria-current={isActive ? "page" : undefined}
            className={`flex size-8.5 items-center justify-center rounded-lg text-xs font-bold transition-all sm:size-9 sm:text-sm border border-[#1E293B] shadow-[1.5px_1.5px_0px_#1E293B] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none cursor-pointer ${
              isActive
                ? "bg-[#FF5C77] text-white"
                : "bg-white text-[#1E293B] hover:bg-[#FFF5EF] hover:text-[#FF5C77]"
            }`}
          >
            {p}
          </button>
        )
      })}

      {/* Next Button */}
      <button
        type="button"
        disabled={currentPage >= totalPages}
        onClick={() => onPageChange(Math.min(currentPage + 1, totalPages))}
        aria-label="Trang tiếp theo"
        className={`flex size-8.5 items-center justify-center rounded-lg border border-[#1E293B] text-xs font-bold transition-all sm:size-9 sm:text-sm ${
          currentPage >= totalPages
            ? "opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-300"
            : "bg-white text-[#1E293B] shadow-[1.5px_1.5px_0px_#1E293B] hover:bg-[#FFF5EF] hover:text-[#FF5C77] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none cursor-pointer"
        }`}
      >
        →
      </button>
    </nav>
  )
}

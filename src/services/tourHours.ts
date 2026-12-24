import type { TourCalculationResult } from "@/types/tourPlanner"

export type TourWindow = { start: number; available: number }
type Hours = [number, number][] | null

function minutes(time: string) {
  const match = time.trim().match(/^([01]?\d|2[0-3])(?:[:h]([0-5]\d)|h)$/i)
  return match ? Number(match[1]) * 60 + Number(match[2] || 0) : NaN
}

// An earlier return time means the following day. A blank deadline is optional.
export function tourWindow(departure: string, deadline = ""): TourWindow | null {
  const start = minutes(departure)
  const end = deadline ? minutes(deadline) : Infinity
  if (!Number.isFinite(start) || Number.isNaN(end) || start === end) return null
  return { start, available: end - start + (end < start ? 1440 : 0) }
}

// Only interpret complete, daily schedules. Weekday exceptions need verification.
export function parseHours(raw?: string | null): Hours {
  const value = raw?.trim().toLowerCase().replace(/^mở cửa\s*:?\s*/, "")
    .replace(/\s*(?:hằng ngày|hàng ngày|mỗi ngày|hàng tuần từ thứ 2 đến chủ nhật)$/u, "").trim()
  if (!value) return null
  if (/^(24\/7|24h(?:\/24)?|24 giờ|cả ngày|00:00\s*[-–]\s*(?:23:59|24:00))$/.test(value)) return [[0, 2880]]
  const periods: Hours = []
  for (const interval of value.split(/\s*[,;/|]\s*/)) {
    const pair = interval.split(/\s*(?:[-–—]|đến|tới)\s*/)
    if (pair.length !== 2) return null
    const open = minutes(pair[0])
    const close = pair[1] === "24:00" ? 1440 : minutes(pair[1])
    if (!Number.isFinite(open + close) || open === close) return null
    periods.push([open, close < open ? close + 1440 : close])
  }
  return periods
}

export function visitFits(hours: Hours, arrival: number, duration: number) {
  if (!hours) return true
  const t = arrival % 1440
  return hours.some(([open, close]) =>
    (t >= open && t + duration <= close) || t + 1440 + duration <= close)
}

// Recheck the entire visit against the final travel times, including the trip home.
export function checkTourHours(result: TourCalculationResult, window: TourWindow) {
  const visits = result.orderedStops.map((stop, i) => {
    const hours = parseHours(stop.hours)
    if (!hours) return "unknown"
    return visitFits(hours, window.start + result.arrivalMinutes[i], stop.estimatedTimeMinutes)
      ? "open" : "closed"
  })
  const overtime = Math.max(0, result.totalDurationMinutes + result.totalActivityMinutes - window.available)
  return { visits, overtime, fits: overtime === 0 && !visits.includes("closed") }
}

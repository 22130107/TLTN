import type { TourCalculationResult } from "@/types/tourPlanner"

export function localDate(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

// Dùng UTC làm trục số cho giờ địa phương để cộng phút qua ngày, tháng, năm.
export function buildTourSchedule(result: TourCalculationResult, date: string, time: string) {
  const start = Date.parse(`${date}T${time}:00Z`)
  if (!Number.isFinite(start)) return null
  const at = (minutes: number) => {
    const iso = new Date(start + minutes * 60000).toISOString()
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
  }
  const stops = result.orderedStops.map((stop, index) => {
    const arrival = result.arrivalMinutes[index]
    const from = at(arrival)
    const to = at(arrival + stop.estimatedTimeMinutes)
    return {
      stop,
      scheduledDate: from.date,
      timeSlot: `${from.time} - ${to.time}${to.date !== from.date ? " (+1 ngày)" : ""}`,
    }
  })
  const finish = at(result.totalActivityMinutes + result.totalDurationMinutes)
  return { stops, finish }
}

type Appointment = { date: string; time: string; status: string }

// Khoảng [bắt đầu, kết thúc) cho phép hai lịch tiếp nối đúng cùng một phút.
export function overlappingAppointments<T extends Appointment>(
  appointments: T[], date: string, time: string, duration: number,
) {
  const start = Date.parse(`${date}T${time}:00Z`)
  const finish = start + duration * 60000
  return appointments.filter(item => {
    if (item.status !== "upcoming") return false
    const range = item.time.match(/^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/)
    if (!range) return false
    const stamp = (value: string) => Date.parse(item.date + "T" + value.padStart(5, "0") + ":00Z")
    const from = stamp(range[1])
    let to = stamp(range[2])
    if (to < from) to += 86400000
    return from < finish && start < to
  })
}

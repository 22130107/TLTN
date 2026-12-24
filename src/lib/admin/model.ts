import type { ScheduleRow } from "@/lib/supabase/types"

export const sections = {
  overview: "Tổng quan",
  places: "Địa điểm",
  categories: "Danh mục",
  schedules: "Lịch hẹn",
  itineraries: "Lịch trình",
  users: "Người dùng",
  reviews: "Đánh giá",
  feedback: "Phản hồi",
}
export type Section = keyof typeof sections
export const roles = {
  user: "Người dùng",
  contributor: "Người đóng góp",
  admin: "Quản trị viên",
}
export type Role = keyof typeof roles
export const states = {
  confirmed: "Đã xác nhận",
  pending: "Chờ xác nhận",
  completed: "Đã ghé",
  cancelled: "Đã hủy",
  open: "Mới",
  processing: "Đang xử lý",
  resolved: "Đã giải quyết",
}
export type Schedule = ScheduleRow & {
  places: { name: string } | null
  itineraries: { title: string } | null
}
export type RecordRow = Record<string, unknown> & { id: string }
export type Feedback = import("@/lib/supabase/types").FeedbackRow
export type Summary = {
  counts: Record<Exclude<Section, "overview">, number | null>
  days: { date: string; schedules: number; reviews: number }[]
  recent: Schedule[]
  pending: number | null
}
export const PAGE_SIZE = 12
export function canManage(role: Role, area: string, method: string) {
  if (!Object.hasOwn(sections, area)) return false
  if (role === "admin") return true
  return (
    role === "contributor" &&
    ["places", "categories"].includes(area) &&
    ["GET", "POST", "PATCH"].includes(method)
  )
}

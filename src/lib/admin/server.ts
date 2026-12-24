import { getAuthenticatedServerUser } from "@/lib/supabase/authServer"
import { createAdminClient } from "@/lib/supabase/server"
import { canManage, type Role } from "./model"

export type DB = ReturnType<typeof createAdminClient>
export class Problem extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
export function check(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw new Problem(message, status)
}
export function isOwner(id: string) {
  return (process.env.HYUN_ADMIN_USER_IDS || "")
    .split(",")
    .some((item) => item.trim() === id && !!id)
}
export function roleOf(id: string, appRole?: string): Role {
  if (isOwner(id)) return "admin"
  return appRole === "admin" || appRole === "contributor" ? appRole : "user"
}
export const unavailable =
  "Chưa có bảng phản hồi. Cần áp dụng 20261223_admin_feedback.sql trên Supabase."
export function missingTable(error: { code?: string } | null) {
  return !!error && ["PGRST205", "42P01", "PGRST200"].includes(error.code || "")
}
export function verify(error: { code?: string } | null) {
  if (!error) return
  if (missingTable(error)) throw new Problem(unavailable, 503)
  if (error.code === "23505") throw new Problem("Dữ liệu đã tồn tại.", 409)
  if (error.code === "23503")
    throw new Problem(
      "Bản ghi đang được sử dụng hoặc liên kết không còn hợp lệ.",
      409,
    )
  throw new Problem(
    "Không thể xử lý dữ liệu. Hãy kiểm tra kết nối và quyền Supabase.",
    503,
  )
}

export type Actor = { id: string; role: Role }
export function endpoint(
  run: (
    db: DB,
    actor: Actor,
    url: URL,
    method: string,
    data: Record<string, unknown>,
  ) => Promise<unknown>,
  admin = true,
) {
  return async (request: Request) => {
    const send = (body: unknown, status = 200) =>
      Response.json(body, {
        status,
        headers: { "Cache-Control": "private, no-store" },
      })
    try {
      const user = await getAuthenticatedServerUser(request)
      check(user, "Vui lòng đăng nhập.", 401)
      const actor = { id: user.id, role: roleOf(user.id, user.appRole) }
      const url = new URL(request.url)
      const area = url.searchParams.get("area") || ""
      if (admin && area === "access" && request.method === "GET")
        return send(actor)
      if (admin)
        check(
          canManage(actor.role, area, request.method),
          "Bạn không có quyền thực hiện thao tác này.",
          403,
        )
      check(
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        "Máy chủ chưa cấu hình quyền quản lý Supabase.",
        503,
      )
      const data =
        request.method === "GET" ? {} : await request.json().catch(() => null)
      check(
        data && typeof data === "object" && !Array.isArray(data),
        "Dữ liệu không hợp lệ.",
      )
      return send(
        await run(createAdminClient(), actor, url, request.method, data),
      )
    } catch (e) {
      if (e instanceof Problem) return send({ error: e.message }, e.status)
      return send(
        { error: "Tạm thời không thể thực hiện. Vui lòng thử lại." },
        500,
      )
    }
  }
}

export function field(
  value: unknown,
  name: string,
  max: number,
  required = false,
) {
  check(value == null || typeof value === "string", name + " không hợp lệ.")
  const result = value?.trim() || ""
  check(!required || result, "Vui lòng nhập " + name.toLowerCase() + ".")
  check(result.length <= max, name + " tối đa " + max + " ký tự.")
  return result
}

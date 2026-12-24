import { supabase } from "@/lib/supabase/client"

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session) throw new ApiError("Vui lòng đăng nhập lại.", 401)
  const response = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    signal,
    headers: {
      Authorization: "Bearer " + session.access_token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data)
    throw new ApiError(
      data?.error || "Không thể kết nối máy chủ.",
      response.status,
    )
  return data
}

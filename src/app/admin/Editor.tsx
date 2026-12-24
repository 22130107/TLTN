import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import {
  roles,
  sections,
  states,
  type RecordRow,
  type Role,
  type Section,
} from "@/lib/admin/model"

export type Option = { id: string; name: string }
export type Edit = { row?: RecordRow; remove?: boolean }
export const scheduleOptions = [
  "pending",
  "confirmed",
  "completed",
  "cancelled",
] as const
export const feedbackOptions = ["open", "processing", "resolved"] as const
export const statusOptions = (values: ReadonlyArray<keyof typeof states>) =>
  values.map((id) => ({ id, name: states[id] }))
export const roleOptions = Object.entries(roles).map(([id, name]) => ({
  id,
  name,
}))

export default function Editor({
  area,
  edit,
  role,
  options,
  close,
  save,
}: {
  area: Section
  edit: Edit
  role: Role
  options: Option[]
  close: () => void
  save: (method: string, body: Record<string, unknown>) => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [image, setImage] = useState(String(edit.row?.image || ""))
  const [uploading, setUploading] = useState(false)
  async function upload(file: File) {
    if (file.size > 5 * 1024 * 1024) {
      setError("Ảnh tối đa 5 MB.")
      return
    }
    setUploading(true)
    setError("")
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) throw new Error("Vui lòng đăng nhập lại.")
      const form = new FormData()
      form.set("file", file)
      form.set("folder", "places")
      const result = await fetch("/api/upload", {
        method: "POST",
        body: form,
        headers: { Authorization: "Bearer " + session.access_token },
      })
      const json = await result.json()
      if (!result.ok || !json.url)
        throw new Error("Tải ảnh chưa thành công. Hãy thử lại hoặc nhập URL.")
      setImage(json.url)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được ảnh.")
    } finally {
      setUploading(false)
    }
  }
  const [error, setError] = useState("")
  const { row, remove } = edit
  const method = remove ? "DELETE" : row ? "PATCH" : "POST"
  const action = remove
    ? "Xóa"
    : !row
      ? "Thêm mới"
      : area === "users"
        ? "Phân quyền"
        : area === "feedback"
          ? "Xử lý"
          : area === "reviews"
            ? "Trả lời"
            : "Chỉnh sửa"
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  const value = (name: string, fallback = "") => String(row?.[name] ?? fallback)
  function input(
    name: string,
    label: string,
    required = false,
    type = "text",
    placeholder = "",
    fallback = "",
  ) {
    return (
      <label key={name}>
        {label}
        {required ? " *" : ""}
        <input
          name={name}
          type={type}
          required={required}
          placeholder={placeholder}
          defaultValue={value(name, fallback)}
          step={type === "number" ? "any" : undefined}
        />
      </label>
    )
  }
  function select(name: string, label: string, items: Option[]) {
    return (
      <label>
        {label} *
        <select name={name} defaultValue={value(name)} required>
          <option value="" disabled>
            Chọn {label.toLowerCase()}
          </option>
          {items.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
    )
  }
  function text(name: string, label: string, max = 2000) {
    return (
      <label className="ad-wide">
        {label}
        <textarea
          rows={4}
          maxLength={max}
          name={name}
          defaultValue={value(name)}
        />
      </label>
    )
  }
  return (
    <dialog
      className="ad-dialog"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy && !uploading) close()
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || uploading) return
          const body: Record<string, unknown> = Object.fromEntries(
            new FormData(e.currentTarget),
          )
          if (row) body.id = row.id
          if (!remove && area === "places")
            body.is_featured = body.is_featured === "on"
          setBusy(true)
          setError("")
          try {
            await save(method, body)
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Không lưu được thay đổi.",
            )
            setBusy(false)
          }
        }}
      >
        <div className="ad-line">
          <h2>
            {action} · {sections[area]}
          </h2>
          <button
            type="button"
            disabled={busy || uploading}
            aria-label="Đóng"
            className="ad-button"
            onClick={close}
          >
            ✕
          </button>
        </div>
        <div className="ad-fields">
          {remove ? (
            <p className="ad-wide">
              Xóa “{value("name") || value("comment")}”
              {area === "reviews" ? " và câu trả lời đi kèm" : ""}? Không thể
              hoàn tác thao tác này.
            </p>
          ) : (
            <>
              {area === "places" && (
                <>
                  {input("name", "Tên địa điểm", true)}
                  {select("category_id", "Danh mục", options)}
                  {input("address", "Địa chỉ", true)}
                  {input("district", "Quận, huyện", true)}
                  {input(
                    "city",
                    "Tỉnh, thành phố",
                    true,
                    "text",
                    "",
                    "TP. Hồ Chí Minh",
                  )}
                  {input("phone", "Điện thoại", false, "tel")}
                  {input("hours", "Giờ mở cửa", false, "text", "08:00 - 22:00")}
                  {input(
                    "price_range",
                    "Khoảng giá",
                    false,
                    "text",
                    "40.000đ - 80.000đ",
                  )}
                  {input("latitude", "Vĩ độ", false, "number", "10.7769")}
                  {input("longitude", "Kinh độ", false, "number", "106.7009")}
                  {input("badge", "Nhãn hiển thị")}
                  {input("tags", "Từ khóa, cách nhau bằng dấu phẩy")}
                  <label className="ad-wide">
                    Đường dẫn ảnh
                    <input
                      name="image"
                      value={image}
                      disabled={uploading}
                      onChange={(e) => setImage(e.target.value)}
                      placeholder="/img/... hoặc https://..."
                    />
                  </label>
                  <label className="ad-wide">
                    {uploading
                      ? "Đang tải ảnh…"
                      : "Hoặc tải ảnh lên HYUN (tối đa 5 MB)"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                      disabled={uploading || busy}
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) void upload(file)
                      }}
                    />
                  </label>
                  {text("story", "Mô tả địa điểm", 5000)}
                  {role === "admin" && (
                    <label className="ad-check ad-wide">
                      <input
                        name="is_featured"
                        type="checkbox"
                        defaultChecked={!!row?.is_featured}
                      />{" "}
                      Nổi bật trên trang chủ
                    </label>
                  )}
                </>
              )}
              {area === "categories" && (
                <>
                  {input("name", "Tên danh mục", true)}
                  {input("icon", "Biểu tượng", false, "text", "☕")}
                  {input(
                    "display_order",
                    "Thứ tự hiển thị",
                    true,
                    "number",
                    "",
                    "0",
                  )}
                  {text("description", "Mô tả", 1000)}
                </>
              )}
              {area === "schedules" && (
                <>
                  <p className="ad-wide ad-note">
                    {String(
                      (row?.places as { name?: string })?.name || row?.id,
                    )}{" "}
                    · {value("notes") || "Không có ghi chú"}
                  </p>
                  {input("scheduled_date", "Ngày hẹn", true, "date")}
                  {input(
                    "time_slot",
                    "Khung giờ",
                    true,
                    "text",
                    "18:00 - 19:30",
                  )}
                  {input("party_size", "Số khách", true, "number")}
                  {select(
                    "status",
                    "Trạng thái",
                    statusOptions(scheduleOptions),
                  )}
                </>
              )}
              {area === "itineraries" && (
                <>
                  {input("title", "Tên lịch trình", true)}
                  {text("description", "Mô tả")}
                </>
              )}
              {area === "users" && (
                <>
                  <p className="ad-wide ad-note">
                    {value("email") || value("id")}
                  </p>
                  {select("role", "Vai trò", roleOptions)}
                  <p className="ad-wide">
                    Người đóng góp có thể thêm, sửa địa điểm và danh mục. Quản
                    trị viên có toàn quyền quản lý, bao gồm phân quyền tài khoản
                    khác.
                  </p>
                </>
              )}
              {(area === "reviews" || area === "feedback") && (
                <>
                  <div className="ad-note ad-wide">
                    <b>
                      {area === "reviews"
                        ? value("author_name") + " · " + value("rating") + " ★"
                        : value("subject")}
                    </b>
                    <p>{value("message") || value("comment")}</p>
                    {row?.schedule_id != null && (
                      <small>Lịch hẹn · {value("schedule_id")}</small>
                    )}
                  </div>
                  {area === "feedback" &&
                    select(
                      "status",
                      "Trạng thái",
                      statusOptions(feedbackOptions),
                    )}
                  {text(
                    "reply",
                    area === "reviews"
                      ? "Trả lời công khai (để trống để gỡ trả lời)"
                      : "Trả lời riêng cho người gửi",
                  )}
                </>
              )}
            </>
          )}
        </div>
        {error && (
          <p className="ad-error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button
            type="button"
            className="ad-button"
            disabled={busy || uploading}
            onClick={close}
          >
            Hủy
          </button>
          <button
            type="submit"
            className={remove ? "ad-primary ad-danger" : "ad-primary"}
            disabled={busy || uploading}
          >
            {busy
              ? "Đang xử lý…"
              : remove
                ? "Xác nhận xóa"
                : row
                  ? "Lưu thay đổi"
                  : "Tạo mới"}
          </button>
        </footer>
      </form>
    </dialog>
  )
}

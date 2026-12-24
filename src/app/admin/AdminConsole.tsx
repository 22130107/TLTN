"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { api, ApiError } from "@/lib/admin/client"
import {
  canManage,
  PAGE_SIZE,
  roles,
  sections,
  type RecordRow,
  type Role,
  type Section,
  type Summary,
} from "@/lib/admin/model"
import Overview, { Icon, Status } from "./Overview"
import Editor, {
  type Edit,
  type Option,
  roleOptions,
  feedbackOptions,
  scheduleOptions,
  statusOptions,
} from "./Editor"

type Access = { id: string; role: Role }
type List = {
  items: RecordRow[]
  total: number
  categories?: Option[]
  repliesUnavailable?: boolean
}
const columns = {
  places: ["Tên địa điểm", "Khu vực", "Danh mục", "Giờ mở cửa"],
  categories: ["Tên danh mục", "Mô tả", "Số địa điểm", "Thứ tự"],
  schedules: ["Địa điểm", "Ngày hẹn", "Số khách", "Trạng thái"],
  itineraries: ["Tên lịch trình", "Ngày bắt đầu", "Ngày kết thúc", "Điểm hẹn"],
  feedback: ["Tiêu đề", "Nội dung", "Ngày gửi", "Trạng thái"],
  users: ["Tài khoản", "Ngày tham gia", "Vai trò"],
  reviews: ["Người đánh giá", "Nhận xét", "Điểm", "Trả lời"],
}
const searchLabels = {
  places: "tên địa điểm",
  categories: "tên danh mục",
  schedules: "mã lịch hẹn",
  itineraries: "tên lịch trình",
  feedback: "tiêu đề",
  reviews: "nội dung",
  users: "email, tên hoặc mã",
}
function formatDate(value: unknown) {
  return value ? String(value).slice(0, 10).split("-").reverse().join("/") : "—"
}
function Cells({
  area,
  row,
  options,
}: {
  area: Section
  row: RecordRow
  options: Option[]
}) {
  const val = (key: string) => String(row[key] ?? "")
  const title = (name: string, sub: string) => (
    <td>
      <b>{name}</b>
      <small>{sub}</small>
    </td>
  )
  const place = (row.places as { name: string } | null)?.name || val("place_id")
  switch (area) {
    case "places":
      return (
        <>
          <td>
            <Link
              className="ad-link"
              href={"/places/" + encodeURIComponent(row.id)}
            >
              {val("name")}
            </Link>
            <small>{val("address")}</small>
          </td>
          <td>{val("district")}</td>
          <td>
            {options.find((c) => c.id === row.category_id)?.name ||
              "Chưa phân loại"}
          </td>
          <td>{val("hours") || "—"}</td>
        </>
      )
    case "categories":
      return (
        <>
          <td>
            <b>
              {val("icon")} {val("name")}
            </b>
          </td>
          <td>{val("description")}</td>
          <td>{val("places_count")}</td>
          <td>{val("display_order")}</td>
        </>
      )
    case "users":
      return (
        <>
          {title(val("email") || val("name"), val("name") || row.id)}
          <td>{formatDate(row.created_at)}</td>
          <td>
            <span className="ad-tag">{roles[(row.role as Role)]}</span>
          </td>
        </>
      )
    case "schedules":
      return (
        <>
          {title(
            place,
            row.id +
              " · " +
              ((row.itineraries as { title: string })?.title || "Lịch hẹn lẻ"),
          )}
          {title(formatDate(row.scheduled_date), val("time_slot"))}
          <td>{val("party_size")}</td>
          <td>
            <Status value={val("status")} />
          </td>
        </>
      )
    case "itineraries":
      return (
        <>
          {title(val("title"), val("description"))}
          <td>{formatDate(row.start_date)}</td>
          <td>{formatDate(row.end_date)}</td>
          <td>{(row.schedules as unknown[])?.length || 0}</td>
        </>
      )
    case "reviews":
      return (
        <>
          {title(val("author_name"), place)}
          <td>
            <span className="ad-clip">{val("comment")}</span>
            <small>{formatDate(row.created_at)}</small>
          </td>
          <td>
            <b>{val("rating")} ★</b>
          </td>
          <td>{row.reply ? "Đã trả lời" : "Chưa trả lời"}</td>
        </>
      )
    case "feedback":
      return (
        <>
          {title(val("subject"), val("schedule_id") || "Góp ý chung")}
          <td>
            <span className="ad-clip">{val("message")}</span>
          </td>
          <td>{formatDate(row.created_at)}</td>
          <td>
            <Status value={val("status")} />
          </td>
        </>
      )
  }
}

function Gate({
  message,
  action,
  label,
  id,
}: {
  message: string
  action?: () => void
  label?: string
  id?: string
}) {
  return (
    <main className="ad-gate">
      <section className="ad-card">
        <i>
          <Icon name="overview" />
        </i>
        <h1>Quản trị HYUN</h1>
        <p role="status">{message}</p>
        {id && (
          <p>
            <small>Mã tài khoản của bạn</small>
            <code className="select-all break-all text-xs">{id}</code>
          </p>
        )}
        {action && (
          <button className="ad-primary" onClick={action}>
            {label}
          </button>
        )}
        <Link href="/" className="ad-link">
          ← Về trang chủ
        </Link>
      </section>
    </main>
  )
}

export default function AdminConsole() {
  const { user, isLoading, openAuthModal } = useAuth()
  return (
    <div className="hyun-admin">
      {isLoading ? (
        <Gate message="Đang kiểm tra phiên đăng nhập…" />
      ) : !user ? (
        <Gate
          message="Đăng nhập bằng tài khoản quản trị viên hoặc người đóng góp."
          action={() => openAuthModal("login")}
          label="Đăng nhập"
        />
      ) : (
        <Workspace key={user.id} id={user.id} email={user.email || ""} />
      )}
    </div>
  )
}

function Workspace({ id, email }: { id: string; email: string }) {
  const [role, setRole] = useState<Role>()
  const [accessError, setAccessError] = useState("")
  const [attempt, retry] = useState(0)
  const [area, setArea] = useState<Section>("overview")
  const [page, setPage] = useState(1)
  const [q, setQ] = useState("")
  const [filter, setFilter] = useState("")
  const [tour, setTour] = useState<Option>()
  const [version, refresh] = useState(0)
  const [result, setResult] = useState<{
    key: string
    data?: Summary | List
    error?: string
  }>()
  const [edit, setEdit] = useState<Edit>()
  const [notice, setNotice] = useState("")

  useEffect(() => {
    const signal = new AbortController()
    setAccessError("")
    api<Access>("admin?area=access", "GET", undefined, signal.signal)
      .then((actor) => {
        if (signal.signal.aborted || actor.id !== id) return
        setArea(actor.role === "contributor" ? "places" : "overview")
        setRole(actor.role)
      })
      .catch(() => {
        if (!signal.signal.aborted)
          setAccessError("Không xác minh được quyền truy cập.")
      })
    return () => signal.abort()
  }, [id, attempt])

  const path =
    "admin?" +
    new URLSearchParams({
      area,
      page: String(page),
      q,
      filter,
      tour: tour?.id || "",
    })
  const key = path + ":" + version
  useEffect(() => {
    if (!role || !canManage(role, area, "GET")) return
    const controller = new AbortController()
    const timer = window.setTimeout(
      () => {
        api<Summary | List>(path, "GET", undefined, controller.signal)
          .then((data) => {
            if (controller.signal.aborted) return
            if ("items" in data && !data.items.length && page > 1) {
              setPage(Math.max(1, Math.ceil(data.total / PAGE_SIZE)))
              return
            }
            setResult({ key, data })
          })
          .catch((error) => {
            if (controller.signal.aborted) return
            if (
              error instanceof ApiError &&
              [401, 403].includes(error.status)
            ) {
              setRole("user")
              setResult(undefined)
              return
            }
            setResult({ key, error: error.message || "Lỗi tải dữ liệu." })
          })
      },
      q ? 250 : 0,
    )
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [key, path, area, role, page, q])

  if (!role && !accessError)
    return <Gate message="Đang kiểm tra quyền truy cập…" />
  if (!role || role === "user")
    return (
      <Gate
        id={id}
        message={accessError || "Tài khoản này chưa được cấp quyền quản lý."}
        action={() => {
          setRole(undefined)
          retry((n) => n + 1)
        }}
        label="Kiểm tra lại"
      />
    )
  const admin = role === "admin"
  const go = (next: Section, selected?: Option) => {
    setArea(next)
    setQ("")
    setFilter("")
    setTour(selected)
    setPage(1)
    setNotice("")
    setEdit(undefined)
  }
  const loading = result?.key !== key
  const data = loading ? undefined : result.data
  const list = data && "items" in data ? data : undefined
  const options = list?.categories || []
  const pages = Math.max(1, Math.ceil((list?.total || 0) / PAGE_SIZE))
  const filters =
    area === "users"
      ? roleOptions
      : area === "schedules"
        ? statusOptions(scheduleOptions)
        : area === "feedback"
          ? statusOptions(feedbackOptions)
          : area === "places"
            ? options
            : area === "reviews"
              ? [5, 4, 3, 2, 1].map((n) => ({
                  id: String(n),
                  name: n + " sao",
                }))
              : []
  const catalog = area === "places" || area === "categories"
  return (
    <div className="ad-shell">
      <aside>
        <Link className="ad-brand" href="/">
          <span>H</span>HYUN<small>Quản trị</small>
        </Link>
        <nav aria-label="Quản trị">
          {(Object.keys(sections) as Section[])
            .filter((s) => canManage(role, s, "GET"))
            .map((s) => (
              <button
                key={s}
                aria-current={s === area ? "page" : undefined}
                onClick={() => go(s)}
              >
                <Icon name={s} />
                {sections[s]}
              </button>
            ))}
        </nav>
        <Link href="/" className="ad-home">
          ← Về trang chủ
        </Link>
      </aside>
      <main>
        <header>
          <div>
            <small>KHÔNG GIAN QUẢN LÝ</small>
            <h1>{sections[area]}</h1>
          </div>
          <div className="ad-account">
            <span>{email.slice(0, 1).toUpperCase() || "H"}</span>
            <div>
              <b>{roles[role]}</b>
              <small>{email}</small>
            </div>
          </div>
        </header>
        <div className="ad-tools">
          {area === "overview" ? (
            <p>
              Số liệu toàn hệ thống · {new Date().toLocaleDateString("vi-VN")}
            </p>
          ) : (
            <>
              <input
                type="search"
                value={q}
                maxLength={100}
                onChange={(e) => {
                  setQ(e.target.value)
                  setPage(1)
                }}
                placeholder={"Tìm theo " + searchLabels[area]}
                aria-label={"Tìm theo " + searchLabels[area]}
              />
              {(filters.length > 0 || filter) && (
                <select
                  value={filter}
                  aria-label="Bộ lọc"
                  onChange={(e) => {
                    setFilter(e.target.value)
                    setPage(1)
                  }}
                >
                  <option value="">Tất cả</option>
                  {filters.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
          <button
            className="ad-button"
            disabled={loading}
            onClick={() => {
              setNotice("")
              refresh((v) => v + 1)
            }}
          >
            ↻ Làm mới
          </button>
          {catalog && (
            <button
              disabled={!list}
              className="ad-primary"
              onClick={() => setEdit({})}
            >
              ＋ Thêm {area === "places" ? "địa điểm" : "danh mục"}
            </button>
          )}
        </div>
        {tour && (
          <button className="ad-button" onClick={() => go("schedules")}>
            {tour.name} · Bỏ lọc ✕
          </button>
        )}
        {notice && (
          <p role="status" className="ad-success">
            {notice}
          </p>
        )}
        {loading ? (
          <div className="ad-card" role="status">
            Đang tải dữ liệu…
          </div>
        ) : result?.error ? (
          <p role="alert" className="ad-error">
            {result.error}
          </p>
        ) : data && "counts" in data ? (
          <Overview data={data} go={go} />
        ) : (
          list &&
          area !== "overview" && (
            <section className="ad-card ad-list">
              <div className="ad-line">
                <h2>
                  {sections[area]}{" "}
                  <small>· {list.total.toLocaleString("vi-VN")}</small>
                </h2>
                <small>
                  Trang {page} / {pages}
                </small>
              </div>
              {list.repliesUnavailable && (
                <p className="ad-error">Chưa kết nối bảng trả lời đánh giá.</p>
              )}
              <div className="ad-scroll">
                <table>
                  <thead>
                    <tr>
                      {columns[area].map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.items.map((row) => (
                      <tr key={row.id}>
                        <Cells row={row} area={area} options={options} />
                        <td>
                          <div className="ad-actions">
                            {area === "itineraries" && (
                              <button
                                onClick={() =>
                                  go("schedules", {
                                    id: row.id,
                                    name: String(row.title),
                                  })
                                }
                              >
                                Xem điểm
                              </button>
                            )}
                            {area === "users" &&
                            (row.locked || row.id === id) ? (
                              <small>
                                {row.id === id ? "Bạn" : "Chủ hệ thống"}
                              </small>
                            ) : (
                              <button
                                disabled={
                                  area === "reviews" && list.repliesUnavailable
                                }
                                onClick={() => setEdit({ row })}
                              >
                                {area === "users"
                                  ? "Phân quyền"
                                  : area === "reviews"
                                    ? "Trả lời"
                                    : area === "feedback"
                                      ? "Xử lý"
                                      : "Sửa"}
                              </button>
                            )}
                            {admin && (catalog || area === "reviews") && (
                              <button
                                className="remove"
                                onClick={() => setEdit({ row, remove: true })}
                              >
                                Xóa
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!list.items.length && (
                <p className="ad-empty">
                  {q || filter
                    ? "Không tìm thấy kết quả phù hợp."
                    : "Chưa có dữ liệu."}
                </p>
              )}
              <footer>
                <button
                  className="ad-button"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  ← Trước
                </button>
                <button
                  className="ad-button"
                  disabled={page >= pages}
                  onClick={() => setPage(page + 1)}
                >
                  Sau →
                </button>
              </footer>
            </section>
          )
        )}
      </main>
      {edit && (
        <Editor
          area={area}
          edit={edit}
          role={role}
          options={options}
          close={() => setEdit(undefined)}
          save={async (method, body) => {
            try {
              await api("admin?area=" + area, method, body)
            } catch (error) {
              if (
                error instanceof ApiError &&
                [401, 403].includes(error.status)
              ) {
                setEdit(undefined)
                setRole("user")
                setResult(undefined)
              }
              throw error
            }
            setEdit(undefined)
            setNotice(
              method === "DELETE" ? "Đã xóa bản ghi." : "Đã lưu thay đổi.",
            )
            refresh((v) => v + 1)
          }}
        />
      )}
    </div>
  )
}

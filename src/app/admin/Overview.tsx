import { sections, states, type Section, type Summary } from "@/lib/admin/model"

const paths = {
  overview: "M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z",
  places:
    "M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 1116 0z M15 10a3 3 0 11-6 0 3 3 0 016 0",
  categories: "M3 4h9l9 9-8 8-10-10V4zM8 8h.01",
  schedules: "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 15h2M14 15h2",
  itineraries:
    "M6 9a3 3 0 100-6 3 3 0 000 6zM18 21a3 3 0 100-6 3 3 0 000 6zM9 6h8a3 3 0 010 6H7a3 3 0 000 6h8",
  users:
    "M15 21v-2a5 5 0 00-5-5H7a5 5 0 00-5 5v2M12 7a4 4 0 11-8 0 4 4 0 018 0M16 3a4 4 0 010 8M17 14q5 1 5 7",
  reviews: "M12 2l3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1z",
  feedback: "M3 4h18v13H9l-6 4zM8 9h8M8 13h4",
}

export function Icon({ name }: { name: Section }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

export function Status({ value }: { value: string }) {
  return (
    <span className={"ad-tag ad-" + value}>
      {states[(value as keyof typeof states)] || value}
    </span>
  )
}

export default function Overview({
  data,
  go,
}: {
  data: Summary
  go: (s: Section) => void
}) {
  const max = Math.max(1, ...data.days.flatMap((d) => [d.schedules, d.reviews]))
  const totals = (key: "schedules" | "reviews") =>
    data.days.reduce((sum, d) => sum + d[key], 0)
  return (
    <>
      <div className="ad-metrics">
        {(["places", "users", "schedules", "reviews"] as const).map((k) => (
          <button
            key={k}
            onClick={() => go(k)}
            className={"ad-card metric-" + k}
          >
            <span>
              <i>
                <Icon name={k} />
              </i>
              {sections[k]}
            </span>
            <strong>{data.counts[k]?.toLocaleString("vi-VN") ?? "—"}</strong>
            <small>
              {k === "places"
                ? data.counts.categories + " danh mục"
                : k === "users"
                  ? "Tài khoản đã đăng ký"
                  : k === "schedules"
                    ? data.counts.itineraries + " lịch trình"
                    : "Nhận xét trên HYUN"}
            </small>
          </button>
        ))}
      </div>
      <div className="ad-panels">
        <section className="ad-card">
          <div className="ad-line">
            <h2>Hoạt động 7 ngày qua</h2>
            <small>Giờ Việt Nam</small>
          </div>
          <div className="ad-legend">
            <span>Lịch hẹn mới · {totals("schedules")}</span>
            <span>Đánh giá mới · {totals("reviews")}</span>
          </div>
          <div className="ad-bars">
            {data.days.map((d) => (
              <div key={d.date}>
                <div className="ad-pair">
                  {(["schedules", "reviews"] as const).map((key) => (
                    <div
                      key={key}
                      title={sections[key] + " · " + d[key]}
                      aria-label={
                        sections[key] + " ngày " + d.date + " · " + d[key]
                      }
                      style={{ height: (d[key] / max) * 86 + "%" }}
                    >
                      <b>{d[key]}</b>
                    </div>
                  ))}
                </div>
                <small>{d.date.slice(5).split("-").reverse().join("/")}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="ad-card ad-support">
          <i>
            <Icon name="feedback" />
          </i>
          <h2>Hộp thư hỗ trợ</h2>
          {data.pending == null ? (
            <p>Cần kết nối bảng phản hồi để nhận góp ý.</p>
          ) : (
            <>
              <strong>{data.pending}</strong>
              <p>
                góp ý đang chờ xử lý trong tổng số {data.counts.feedback} góp ý.
              </p>
            </>
          )}
          <button className="ad-primary" onClick={() => go("feedback")}>
            Mở hộp thư →
          </button>
        </section>
      </div>
      <section className="ad-card">
        <div className="ad-line">
          <h2>Lịch hẹn vừa tạo</h2>
          <button className="ad-link" onClick={() => go("schedules")}>
            Xem tất cả →
          </button>
        </div>
        {data.recent.length ? (
          data.recent.map((s) => (
            <div className="ad-recent" key={s.id}>
              <div>
                <b>{s.places?.name || s.id}</b>
                <small>{s.itineraries?.title || "Lịch hẹn lẻ"}</small>
              </div>
              <span>
                {s.scheduled_date.split("-").reverse().join("/")} ·{" "}
                {s.time_slot}
              </span>
              <Status value={s.status} />
            </div>
          ))
        ) : (
          <p>Chưa có lịch hẹn.</p>
        )}
      </section>
    </>
  )
}

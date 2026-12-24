import type { Metadata } from "next"
import AdminConsole from "./AdminConsole"
import "./admin.css"

export const metadata: Metadata = {
  title: "Quản trị | HYUN",
  robots: { index: false, follow: false },
}

export default function AdminPage() {
  return <AdminConsole />
}

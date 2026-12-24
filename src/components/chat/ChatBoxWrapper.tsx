"use client"

import { usePathname } from "next/navigation"
import dynamic from "next/dynamic"

const ChatBox = dynamic(() => import("@/components/ChatBox"), {
  ssr: false,
})

export default function ChatBoxWrapper() {
  const path = usePathname()
  return path === "/admin" ? null : <ChatBox />
}

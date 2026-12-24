"use client"

import type { ReactNode } from "react"
import { AuthProvider } from "@/contexts/AuthContext"
import { FavoritesProvider } from "@/contexts/FavoritesContext"
import { CoupleProvider } from "@/hooks/useCouple"
import AuthModal from "@/components/auth/AuthModal"
import AuthToast from "@/components/auth/AuthToast"

export default function AppProviders({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <FavoritesProvider>
        <CoupleProvider>{children}</CoupleProvider>
        <AuthModal />
        <AuthToast />
      </FavoritesProvider>
    </AuthProvider>
  )
}

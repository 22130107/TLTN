"use client"

import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import MainHeader from "@/components/navigation/MainHeader"
import MainFooter from "@/components/navigation/MainFooter"
import ProfileHeroSection from "@/components/profile/ProfileHeroSection"
import ProfileDashboard from "@/components/profile/ProfileDashboard"
import EditProfileModal from "@/components/profile/EditProfileModal"
import { useAuth } from "@/contexts/AuthContext"

export default function ProfilePage() {
  const { user, profile, isLoading, openAuthModal } = useAuth()
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const hasPromptedLoginRef = useRef(false)

  useEffect(() => {
    if (!isLoading && !user && !hasPromptedLoginRef.current) {
      hasPromptedLoginRef.current = true
      openAuthModal("login")
    }
    if (user) {
      hasPromptedLoginRef.current = false
    }
  }, [isLoading, user, openAuthModal])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#fdefdf] text-[#111111] flex flex-col justify-between">
        <div className="w-full">
          <MainHeader />
          <main className="mx-auto max-w-3xl px-4 py-20 text-center">
            <div className="rounded-2xl border-2 border-[#1E293B] bg-white p-8 shadow-[4px_4px_0px_#1E293B]">
              <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-4 border-[#FFE4E8] border-t-[#FF5376]" />
              <p className="text-sm font-bold text-[#1E293B]">
                Đang xác thực phiên đăng nhập...
              </p>
            </div>
          </main>
        </div>
        <MainFooter />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#fdefdf] text-[#111111] selection:bg-[#E55067] selection:text-white flex flex-col justify-between">
        <div className="w-full">
          <MainHeader />
          <main className="mx-auto max-w-xl px-4 py-16 sm:py-24">
            <div className="rounded-3xl border-2 border-[#1E293B] bg-white p-6 sm:p-10 text-center shadow-[5px_5px_0px_#1E293B]">
              <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl border-2 border-[#1E293B] bg-[#FFF0ED] text-3xl shadow-[2px_2px_0px_#1E293B]">
                🔒
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-[#1E293B]">
                Yêu cầu đăng nhập
              </h1>
              <p className="mt-2 text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
                Trang hồ sơ cá nhân chỉ dành cho thành viên đã đăng nhập. Vui
                lòng đăng nhập để xem thông tin cá nhân, danh sách yêu thích và
                lịch trình ẩm thực của bạn.
              </p>
              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => openAuthModal("login")}
                  className="w-full sm:w-auto rounded-full border-2 border-[#1E293B] bg-[#FF5376] px-6 py-2.5 text-xs sm:text-sm font-black text-white shadow-[2.5px_2.5px_0px_#1E293B] hover:bg-[#ff3b65] transition-all cursor-pointer"
                >
                  Đăng nhập / Đăng ký ngay
                </button>
                <Link
                  href="/"
                  className="w-full sm:w-auto rounded-full border-2 border-[#1E293B] bg-[#FFF8F5] px-6 py-2.5 text-xs sm:text-sm font-black text-[#1E293B] shadow-[2px_2px_0px_#1E293B] hover:bg-slate-100 transition-all"
                >
                  Về trang chủ
                </Link>
              </div>
            </div>
          </main>
        </div>
        <MainFooter />
      </div>
    )
  }

  const displayName =
    profile?.display_name ||
    (user.user_metadata?.full_name as string) ||
    user.email?.split("@")[0] ||
    "Thực khách HYUN"

  const activeProfile = {
    name: displayName,
    avatarUrl: profile?.avatar_url || user.user_metadata?.avatar_url || "/img/profile-avatar.png",
    bio: profile?.bio || "",
    locationName: profile?.location_name || "",
    joinedYear: new Date(profile?.created_at || user.created_at).getFullYear().toString(),
  }

  const handleEditProfile = () => {
    setIsEditModalOpen(true)
  }

  return (
    <div className="min-h-screen bg-[#fdefdf] text-[#111111] selection:bg-[#E55067] selection:text-white flex flex-col justify-between">
      <div className="w-full">
        <MainHeader />

        <ProfileHeroSection
          profile={activeProfile}
          onEditProfile={handleEditProfile}
        />

        <main>
          <ProfileDashboard key={user.id} onOpenEditModal={handleEditProfile} />
        </main>
      </div>

      <MainFooter />

      {isEditModalOpen && (
        <EditProfileModal key={user.id} isOpen onClose={() => setIsEditModalOpen(false)} />
      )}
    </div>
  )
}

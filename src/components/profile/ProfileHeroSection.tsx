"use client"

import Image from "next/image"
import { useCouple } from "@/hooks/useCouple"
import { useFavorites } from "@/contexts/FavoritesContext"
import { daysTogether } from "@/services/chatMessages"

interface ProfileHeroSectionProps {
  profile: {
    name: string
    avatarUrl: string
    bio: string
    locationName: string
    joinedYear: string
  }
  onEditProfile: () => void
}

export default function ProfileHeroSection({ profile, onEditProfile }: ProfileHeroSectionProps) {
  const { favorites } = useFavorites()
  const { couple, incomingRequests, outgoingRequests, isLoading, error } = useCouple()
  const name = couple?.partner?.display_name || "người thương"
  const connection = isLoading ? "Đang tải…" : error ? "Kiểm tra kết nối"
    : couple ? `${daysTogether(couple.anniversary_date)} ngày bên ${name}`
    : incomingRequests.length ? `${incomingRequests.length} lời mời ghép đôi`
    : outgoingRequests.length ? "Đang chờ phản hồi" : "Kết nối người thương"

  return (
    <section className="relative overflow-hidden bg-[#fdefdf] px-3 pt-24 sm:px-6 sm:pt-36 lg:px-8 lg:pt-44">
      <div className="absolute inset-x-0 top-0 h-44 sm:h-56 lg:h-72">
        <Image src="/img/herosection-profile.webp" alt="" fill priority sizes="100vw"
          className="object-cover object-center" />
      </div>
      <div className="relative mx-auto flex max-w-[1460px] flex-col items-center gap-4 rounded-2xl border-2 border-slate-900 bg-white px-5 pb-5 text-center shadow-[3px_3px_0_#1E293B] sm:flex-row sm:gap-6 sm:py-6 sm:text-left">
        <button onClick={onEditProfile} className="relative -mt-10 shrink-0 sm:mt-0" aria-label="Đổi ảnh đại diện">
          <img src={profile.avatarUrl} alt="" className="size-24 rounded-full border-2 border-slate-900 bg-rose-50 object-cover sm:size-28"
            onError={e => { if (!e.currentTarget.src.endsWith("/img/profile-avatar.png")) e.currentTarget.src = "/img/profile-avatar.png" }} />
          <span className="absolute bottom-0 right-0 grid size-8 place-items-center rounded-full border-2 border-slate-900 bg-amber-200">✎</span>
        </button>
        <div className="min-w-0 flex-1 space-y-2 text-slate-800">
          <h1 className="break-words text-2xl font-black tracking-tight sm:text-3xl">{profile.name}</h1>
          {profile.bio && <p className="max-w-2xl whitespace-pre-wrap break-words text-sm text-slate-600">{profile.bio}</p>}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-600 sm:justify-start">
            {profile.locationName && <span className="max-w-full truncate" title={profile.locationName}>📍 {profile.locationName}</span>}
            <span>Tham gia từ {profile.joinedYear}</span>
            <span className="text-rose-700">♥ {favorites.length} quán đã lưu</span>
          </div>
        </div>
        <div className="flex w-full flex-col gap-2 text-sm font-bold sm:w-52">
          <button onClick={onEditProfile} className="rounded-xl border-2 border-slate-900 bg-white px-3 py-2 shadow-[2px_2px_0_#1E293B] hover:bg-amber-50">
            Chỉnh sửa hồ sơ
          </button>
          <button onClick={() => window.dispatchEvent(new CustomEvent("open-chatbox", { detail: { tab: "couple" } }))}
            className="rounded-xl border-2 border-slate-900 bg-rose-100 px-3 py-2 text-rose-900 shadow-[2px_2px_0_#1E293B] hover:bg-rose-200">
            <span className="block truncate">♥ {connection}</span>
            <span className="text-xs font-medium">{couple ? "Mở cuộc trò chuyện" : "Mở chat cặp đôi"} →</span>
          </button>
        </div>
      </div>
    </section>
  )
}

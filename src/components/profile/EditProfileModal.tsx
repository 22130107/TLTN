"use client" /* Backdrop */ /* Modal Card */ /* Avatar Upload Field */
import { useState, useRef, useEffect } from "react"
import Image from "next/image"
import { useAuth } from "@/contexts/AuthContext"
import { supabase } from "@/lib/supabase/client"
import {
  requestCurrentPosition,
  reverseGeocodeOsm,
} from "@/utils/geolocation"

interface EditProfileModalProps {
  isOpen: boolean
  onClose: () => void
}

export default function EditProfileModal({
  isOpen,
  onClose,
}: EditProfileModalProps) {
  const { profile, user, updateProfile } = useAuth()

  const [displayName, setDisplayName] = useState(profile?.display_name || "")
  const [bio, setBio] = useState(profile?.bio || "")
  const [phone, setPhone] = useState(profile?.phone || "")
  const [locationName, setLocationName] = useState(
    profile?.location_name || "",
  )
  const [latitude, setLatitude] = useState<number | null>(
    profile?.latitude ? Number(profile.latitude) : null,
  )
  const [longitude, setLongitude] = useState<number | null>(
    profile?.longitude ? Number(profile.longitude) : null,
  )
  const [isLocatingGPS, setIsLocatingGPS] = useState(false)
  const [avatarPreview, setAvatarPreview] = useState(
    profile?.avatar_url || "/img/profile-avatar.png",
  )
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [uploadStatus, setUploadStatus] = useState("")
  const [errorMsg, setErrorMsg] = useState("")
  const dirty = useRef(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (profile && !dirty.current) {
      setDisplayName(profile.display_name || "")
      setBio(profile.bio || "")
      setPhone(profile.phone || "")
      setLocationName(profile.location_name || "")
      setLatitude(profile.latitude ? Number(profile.latitude) : null)
      setLongitude(profile.longitude ? Number(profile.longitude) : null)
      setAvatarPreview(profile.avatar_url || "/img/profile-avatar.png")
    }
  }, [profile])

  useEffect(() => {
    return () => { if (avatarPreview.startsWith("blob:")) URL.revokeObjectURL(avatarPreview) }
  }, [avatarPreview])

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) onClose()
    }
    window.addEventListener("keydown", escape)
    return () => window.removeEventListener("keydown", escape)
  }, [isSaving, onClose])

  const handleGetGPS = async () => {
    setIsLocatingGPS(true)
    setErrorMsg("")
    try {
      const pos = await requestCurrentPosition()
      const lat = pos.coords.latitude
      const lng = pos.coords.longitude
      const geo = await reverseGeocodeOsm(lat, lng)

      dirty.current = true
      setLocationName(geo.addressName)
      setLatitude(lat)
      setLongitude(lng)

    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không thể lấy vị trí hiện tại của thiết bị.",
      )
    } finally {
      setIsLocatingGPS(false)
    }
  }

  const handleSelectImageClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.")
      return
    }
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)) {
      setErrorMsg("Vui lòng chọn file hình ảnh hợp lệ (JPG, PNG, WebP).")
      return
    }

    setErrorMsg("")
    dirty.current = true
    setSelectedFile(file)
    const localPreviewUrl = URL.createObjectURL(file)
    setAvatarPreview(localPreviewUrl)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg("")
    setIsSaving(true)

    if (isLocatingGPS) {
      setIsSaving(false)
      return
    }
    if (!displayName.trim()) {
      setErrorMsg("Tên hiển thị không được để trống.")
      setIsSaving(false)
      return
    }

    let finalAvatarUrl = profile?.avatar_url
    if (selectedFile) {
      setUploadStatus("Đang tải ảnh lên Cloudflare R2...")
      try {
        const formData = new FormData()
        formData.append("file", selectedFile)
        formData.append("folder", "avatars")

        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData?.session?.access_token
        const headers: Record<string, string> = {}
        if (token) {
          headers["Authorization"] = `Bearer ${token}`
        }

        const uploadRes = await fetch("/api/upload", {
          method: "POST",
          headers,
          body: formData,
        })

        const uploadData = await uploadRes.json()

        if (!uploadRes.ok || !uploadData.success) {
          throw new Error(uploadData.error || "Tải ảnh lên R2 thất bại.")
        }

        finalAvatarUrl = uploadData.url
      } catch (uploadErr) {
        setErrorMsg(
          "Lỗi tải ảnh: " +
            (uploadErr instanceof Error ? uploadErr.message : "Thất bại"),
        )
        setIsSaving(false)
        setUploadStatus("")
        return
      }
    }
    setUploadStatus("Đang cập nhật hồ sơ...")
    const { error } = await updateProfile({
      display_name: displayName.trim(),
      bio: bio.trim(),
      phone: phone.trim(),
      ...(locationName.trim() !== (profile?.location_name || "") ||
        latitude !== (profile?.latitude ?? null) || longitude !== (profile?.longitude ?? null)
        ? { location_name: locationName.trim(), latitude, longitude } : {}),
      ...(finalAvatarUrl ? { avatar_url: finalAvatarUrl } : {}),
    })

    if (error) {
      setErrorMsg("Không thể cập nhật hồ sơ: " + error.message)
    } else {
      onClose()
    }

    setIsSaving(false)
    setUploadStatus("")
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      {}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
        onClick={isSaving ? undefined : onClose}
        aria-hidden="true"
      />

      {}
      <div role="dialog" aria-modal="true" aria-label="Chỉnh sửa hồ sơ" className="relative z-10 max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-xl border border-[#1E293B] bg-white p-5 sm:p-6 shadow-[3px_3px_0px_#1E293B] animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-[#E8DDD1] mb-4">
          <h2 className="text-base sm:text-[17px] font-bold text-[#1E293B]">
            Chỉnh sửa thông tin cá nhân
          </h2>
          <button
            type="button"
            onClick={isSaving ? undefined : onClose}
            className="size-7 rounded-md flex items-center justify-center text-gray-500 hover:bg-neutral-100 hover:text-black transition-colors cursor-pointer"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs font-bold text-rose-700 shadow-[1px_1px_0px_#1E293B]">
            {errorMsg}
          </div>
        )}


        <form onChange={() => { dirty.current = true }} onSubmit={handleSave} className="space-y-4">
          {}
          <div className="flex flex-col sm:flex-row items-center gap-3.5 rounded-lg border border-[#1E293B] bg-[#FAF6F1]/50 p-3.5 shadow-[1px_1px_0px_#1E293B]">
            <div
              onClick={handleSelectImageClick}
              className="relative group size-18 shrink-0 rounded-full border border-[#1E293B] overflow-hidden bg-white shadow-2xs cursor-pointer"
              title="Bấm để thay đổi ảnh đại diện"
            >
              <Image
                src={avatarPreview}
                alt="Avatar"
                width={72}
                height={72}
                unoptimized
                className="size-full object-cover group-hover:scale-105 transition-transform"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[11px] font-semibold transition-opacity">
                Đổi ảnh
              </div>
            </div>

            <div className="flex-1 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <button
                  type="button"
                  onClick={handleSelectImageClick}
                  className="rounded-lg border border-[#1E293B] bg-white px-3 py-1.5 text-xs font-bold text-[#1E293B] shadow-[1px_1px_0px_#1E293B] hover:bg-neutral-50 transition-colors cursor-pointer"
                >
                  Chọn ảnh mới
                </button>
                {selectedFile && (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-[#1E293B] px-2 py-0.5 rounded-md shadow-[1px_1px_0px_#1E293B]">
                    Đã chọn: {selectedFile.name.substring(0, 15)}...
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-[#64748B] leading-relaxed">
                Hỗ trợ JPG, PNG, WebP (Tối đa 5MB). Lưu trữ bảo mật trên
                Cloudflare R2.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1">
              Email đăng nhập (Không thể thay đổi)
            </label>
            <input
              type="text"
              disabled
              value={user?.email || ""}
              className="w-full rounded-lg border border-[#D8C7B5]/50 bg-neutral-100 px-3 py-2 text-xs font-medium text-[#64748B] cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#64748B] mb-1">
              Họ và tên hiển thị
            </label>
            <input
              type="text"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              className="w-full rounded-lg border border-[#1E293B] bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] shadow-[1px_1px_0px_#1E293B] focus:border-[#E55067] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-[#64748B]">
                Vị trí / Khu vực của bạn
              </label>
              <button
                type="button"
                onClick={handleGetGPS}
                disabled={isLocatingGPS}
                className="text-[11px] font-bold text-[#0284C7] hover:underline disabled:opacity-50 cursor-pointer"
                title="Lấy vị trí GPS hiện tại từ thiết bị"
              >
                {isLocatingGPS ? "Đang định vị..." : "Lấy vị trí hiện tại"}
              </button>
            </div>
            <div className="relative">
              <input
                type="text"
                value={locationName}
                onChange={(e) => { setLocationName(e.target.value); setLatitude(null); setLongitude(null) }}
                disabled={isLocatingGPS}
                placeholder="Ví dụ: TP. Hồ Chí Minh"
                className="w-full rounded-lg border border-[#1E293B] bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] shadow-[1px_1px_0px_#1E293B] focus:border-[#E55067] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#64748B] mb-1">
              Số điện thoại liên hệ
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ví dụ: 0901 234 567"
              className="w-full rounded-lg border border-[#1E293B] bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] shadow-[1px_1px_0px_#1E293B] focus:border-[#E55067] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#64748B] mb-1">
              Tiểu sử ẩm thực
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Chia sẻ gu ẩm thực, món ăn bạn yêu thích..."
              className="w-full rounded-lg border border-[#1E293B] bg-white px-3 py-2 text-xs font-medium text-[#1E293B] shadow-[1px_1px_0px_#1E293B] focus:border-[#E55067] focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#E8DDD1]">
            <span className="text-[11px] font-medium text-[#64748B]">
              {uploadStatus}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={isSaving ? undefined : onClose}
                className="rounded-lg border border-[#1E293B] px-4 py-2 text-xs font-bold text-[#64748B] hover:bg-neutral-100 shadow-[1px_1px_0px_#1E293B] transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSaving || isLocatingGPS}
                className="rounded-lg border border-[#1E293B] bg-[#E55067] hover:bg-[#d64058] px-5 py-2 text-xs font-bold text-white shadow-[1.5px_1.5px_0px_#1E293B] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

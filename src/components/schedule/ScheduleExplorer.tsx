"use client"

import { useState, useMemo, useEffect, useCallback, useRef } from "react"
import { getUserItineraries } from "@/services/itineraryClientService"
import type { Itinerary } from "@/types/profile"
import ItinerarySelectorBar from "./ItinerarySelectorBar"
import CreateItineraryModal from "./CreateItineraryModal"
import EditItineraryModal from "./EditItineraryModal"
import InteractiveMap from "@/components/profile/InteractiveMap"
import ScheduleTimeline from "@/components/profile/ScheduleTimeline"
import CreateScheduleModal from "@/components/schedule/CreateScheduleModal"
import SmartDateTourModal from "@/components/schedule/SmartDateTourModal"
import EditScheduleModal, {
  type ScheduleEditTarget,
} from "@/components/schedule/EditScheduleModal"
import {
  deleteScheduleInDb,
} from "@/services/scheduleClientService"
import { useAuth } from "@/contexts/AuthContext"
import { supabase } from "@/lib/supabase/client"
import {
  requestCurrentPosition,
  reverseGeocodeOsm,
  getSavedUserLocation,
  saveUserLocation,
} from "@/utils/geolocation"
import type {
  ScheduleItem,
  ScheduleStatus,
  UserProfile,
  LocationCoordinate,
} from "@/types/profile"
import type { Database } from "@/lib/supabase/types"

type ScheduleRow = Database["public"]["Tables"]["schedules"]["Row"]
type PlaceRow = Database["public"]["Tables"]["places"]["Row"]

interface ScheduleWithPlaceRow extends ScheduleRow {
  places: PlaceRow | null
}

const filterLabelMap: Record<"all" | "upcoming" | "completed", string> = {
  all: "Tất cả",
  upcoming: "Sắp tới",
  completed: "Đã ghé",
}

interface ScheduleExplorerProps {
  initialSchedules: ScheduleItem[]
  userProfile: UserProfile
  places: Array<{
    id: string
    name: string
    address?: string
    district?: string
    latitude?: number
    longitude?: number
    image?: string
    badge?: string
    price_range?: string | null
    hours?: string | null
    menu_items?: any
  }>
}

function mapRowToScheduleItem(row: ScheduleWithPlaceRow): ScheduleItem {
  const place = row.places

  let mappedStatus: ScheduleStatus = "upcoming"
  if (row.status === "completed") {
    mappedStatus = "completed"
  } else if (row.status === "confirmed" || row.status === "pending") {
    mappedStatus = "upcoming"
  }

  let signatureDish = "Món ăn đặc sắc"
  if (place?.menu_items && Array.isArray(place.menu_items)) {
    const items = place.menu_items as Array<{
      isSignature?: boolean
      name?: string
    }>
    const sig = items.find((m) => m?.isSignature)
    if (sig?.name) {
      signatureDish = sig.name
    } else if (items[0]?.name) {
      signatureDish = items[0].name
    }
  }

  return {
    id: row.id,
    itineraryId: row.itinerary_id || undefined,
    placeId: row.place_id,
    userId: row.user_id,
    placeName: place?.name || "Địa điểm ẩm thực",
    category:
      place?.badge || (place?.tags ? place.tags.join(" • ") : "Ẩm thực"),
    address: place?.address || "TP. Hồ Chí Minh",
    date: row.scheduled_date,
    time: row.time_slot,
    status: mappedStatus,
    coordinates: {
      lat: place?.latitude || 10.7769,
      lng: place?.longitude || 106.7009,
    },
    guestsCount: row.party_size || 2,
    signatureDish,
    notes: row.notes || place?.story || "Lịch trình ẩm thực",
    imageUrl: place?.image || "/img/sakura-restaurant.jpg",
  }
}

export default function ScheduleExplorer({
  initialSchedules,
  userProfile,
  places,
}: ScheduleExplorerProps) {
  const { user, profile, openAuthModal } = useAuth()

  // Danh sách lịch hẹn
  const [allItems, setSchedules] = useState<ScheduleItem[]>(initialSchedules)
  const [groups, setGroups] = useState<Itinerary[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Itinerary | null>(null)
  const requestId = useRef(0)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState("")
  const [day, setDay] = useState("")
  const userId = user?.id
  const displayName = profile?.display_name || user?.email?.split("@")[0] || "bạn"
  const items = useMemo(() => allItems.filter(item => item.userId === userId), [allItems, userId])
  const itineraries = useMemo(() => groups.filter(group => group.userId === userId).map(group => ({
    ...group,
    itemsCount: items.filter(item => item.itineraryId === group.id).length,
  })), [groups, items, userId])
  const active = itineraries.find(group => group.id === activeId)
  const grouped = useMemo(() => active ? items.filter(item => item.itineraryId === active.id)
    : activeId === "single" ? items.filter(item => !item.itineraryId) : items, [items, active, activeId])
  const days = useMemo(() => [...new Set(grouped.map(item => item.date))], [grouped])
  const schedules = useMemo(() => day && days.includes(day)
    ? grouped.filter(item => item.date === day) : grouped, [grouped, days, day])

  // Modals state
  const [placeToAdd, setPlaceToAdd] = useState<string>()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isTourModalOpen, setIsTourModalOpen] = useState(false)
  const [editingSchedule, setEditingSchedule] =
    useState<ScheduleEditTarget | null>(null)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)

  // Bộ lọc trạng thái & điểm hẹn đang được chọn
  const [filterStatus, setFilterStatus] =
    useState<"all" | "upcoming" | "completed">("all")
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(
    initialSchedules[0]?.id || null,
  )

  // Vị trí người dùng
  const [currentCoordinate, setCurrentCoordinate] =
    useState<LocationCoordinate>(userProfile.homeCoordinate)
  const [isGPSLocation, setIsGPSLocation] = useState(false)
  const [locationAddress, setLocationAddress] = useState<string | undefined>()
  const [locationAccuracy, setLocationAccuracy] = useState<number | undefined>()
  const [isLocating, setIsLocating] = useState(false)
  const [locationError, setLocationError] = useState<string | null>(null)

  useEffect(() => {
    if (profile?.latitude && profile?.longitude) {
      setCurrentCoordinate({
        lat: Number(profile.latitude),
        lng: Number(profile.longitude),
        addressName: profile.location_name || "Vị trí đã lưu của bạn",
      })
      setLocationAddress(profile.location_name || "Vị trí đã lưu của bạn")
      setIsGPSLocation(true)
    } else {
      const saved = getSavedUserLocation()
      if (saved && saved.isGPS) {
        setCurrentCoordinate({ lat: saved.lat, lng: saved.lng, addressName: saved.addressName })
        setIsGPSLocation(true)
        setLocationAddress(saved.addressName)
        setLocationAccuracy(saved.accuracy)
      }
    }
  }, [profile])

  const handleLocateCurrentPosition = async () => {
    setIsLocating(true)
    setLocationError(null)

    try {
      const pos = await requestCurrentPosition()
      const lat = pos.coords.latitude
      const lng = pos.coords.longitude
      const acc = pos.coords.accuracy
      const geo = await reverseGeocodeOsm(lat, lng)

      const newCoord: LocationCoordinate = {
        lat,
        lng,
        accuracy: acc,
        addressName: geo.addressName,
      }

      setCurrentCoordinate(newCoord)
      setIsGPSLocation(true)
      setLocationAddress(geo.addressName)
      setLocationAccuracy(acc)
      saveUserLocation({
        lat,
        lng,
        accuracy: acc,
        addressName: geo.addressName,
        city: geo.city,
        isGPS: true,
      })
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Không thể lấy vị trí hiện tại."
      setLocationError(message)
    } finally {
      setIsLocating(false)
    }
  }

  // Tải danh sách lịch hẹn của người dùng từ Supabase DB
  const fetchUserSchedules = useCallback(async () => {
    const id = ++requestId.current
    setLoading(!!userId)
    if (!userId) return
    setLoadError("")
    const [appointments, tours] = await Promise.allSettled([
      supabase.from("schedules").select("*, places(*)").eq("user_id", userId)
        .order("scheduled_date").order("time_slot"),
      getUserItineraries(userId),
    ])
    if (id !== requestId.current) return
    setLoading(false)
    if (appointments.status === "fulfilled" && appointments.value.data) {
      setSchedules((appointments.value.data as unknown as ScheduleWithPlaceRow[]).filter(item => item.status !== "cancelled").map(mapRowToScheduleItem))
    } else {
      setLoadError("Không tải được các điểm hẹn.")
    }
    if (tours.status === "fulfilled") setGroups(tours.value)
    else setLoadError("Không tải được danh sách lịch trình.")
  }, [userId])

  function selectGroup(id: string | null) {
    setActiveId(id)
    setDay("")
    setFilterStatus("all")
    setSelectedScheduleId(null)
  }

  function refreshGroup(id: string | null) {
    selectGroup(id)
    void fetchUserSchedules()
  }

  useEffect(() => {
    selectGroup(null)
    setGroups([])
    setSchedules([])
    void fetchUserSchedules()
  }, [fetchUserSchedules])

  // Liên kết từ mục lịch hẹn và quán đã lưu trên hồ sơ.
  useEffect(() => {
    if (!userId || loading) return
    const url = new URL(window.location.href)
    const point = items.find(item => item.id === url.searchParams.get("point"))
    const place = places.find(item => item.id === url.searchParams.get("place"))
    if (point) {
      selectGroup(point.itineraryId || null)
      setSelectedScheduleId(point.id)
      url.searchParams.delete("point")
    } else if (place) {
      setPlaceToAdd(place.id)
      setIsModalOpen(true)
      url.searchParams.delete("place")
    } else return
    window.history.replaceState(null, "", url)
  }, [userId, items, places, loading])

  // Đếm theo filter status
  const schedulesCount = useMemo(() => {
    return {
      all: schedules.length,
      upcoming: schedules.filter((item) => item.status === "upcoming").length,
      completed: schedules.filter((item) => item.status === "completed").length,
    }
  }, [schedules])

  // Lọc theo trạng thái
  const filteredItems = useMemo(() => {
    if (filterStatus === "upcoming") {
      return schedules.filter((item) => item.status === "upcoming")
    }
    if (filterStatus === "completed") {
      return schedules.filter((item) => item.status === "completed")
    }
    return schedules
  }, [filterStatus, schedules])

  useEffect(() => {
    if (filteredItems.length > 0) {
      if (!filteredItems.some((item) => item.id === selectedScheduleId)) {
        setSelectedScheduleId(filteredItems[0].id)
      }
    } else {
      setSelectedScheduleId(null)
    }
  }, [filteredItems, selectedScheduleId])

  const handleFilterChange = (status: "all" | "upcoming" | "completed") => {
    setFilterStatus(status)

    const newItems = schedules.filter((item) => {
      if (status === "all") return true
      return item.status === status
    })

    if (newItems.length > 0) {
      if (!newItems.some((item) => item.id === selectedScheduleId)) {
        setSelectedScheduleId(newItems[0].id)
      }
    } else {
      setSelectedScheduleId(null)
    }
  }

  const handleSelectSchedule = (id: string) => {
    setSelectedScheduleId(id)

    if (typeof document !== "undefined") {
      const element = document.getElementById("schedule-item-" + id)
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "nearest" })
      }
    }
  }

  const handleOpenCreateModal = () => {
    if (!user) {
      openAuthModal("login")
      return
    }
    setIsModalOpen(true)
  }

  const handleOpenSmartTourModal = () => {
    if (!user) {
      openAuthModal("login")
      return
    }
    setIsTourModalOpen(true)
  }

  const handleEditSchedule = (item: ScheduleItem) => {
    setEditingSchedule({
      id: item.id,
      itineraryId: item.itineraryId,
      placeId: item.placeId || "",
      placeName: item.placeName,
      scheduledDate: item.date,
      timeSlot: item.time,
      partySize: item.guestsCount,
      status: item.status === "completed" ? "completed" : "confirmed",
      notes: item.notes,
    })
    setIsEditModalOpen(true)
  }

  const handleDeleteSchedule = async (id: string, placeName: string) => {
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn xóa điểm hẹn "${placeName}" khỏi lịch trình không?`,
      )
    ) {
      return
    }

    const res = await deleteScheduleInDb(id)
    if (res.success) {
      await fetchUserSchedules()
    } else {
      alert("Lỗi khi xóa lịch hẹn: " + (res.error || "Vui lòng thử lại"))
    }
  }

  const filterTabs: Array<{
    id: "all" | "upcoming" | "completed"
    label: string
    count: number
  }> = [
    { id: "all", label: "Tất cả", count: schedulesCount.all },
    { id: "upcoming", label: "Sắp tới", count: schedulesCount.upcoming },
    { id: "completed", label: "Đã ghé", count: schedulesCount.completed },
  ]

  return (
    <>
      {/* Page Title & Filter Bar */}
      <div className="mb-8 rounded-3xl border-2 border-[#1E293B] bg-white p-6 sm:p-8 shadow-[4px_4px_0px_#1E293B]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border-2 border-[#1E293B] px-3.5 py-1 text-xs font-bold text-[#FF5376] uppercase tracking-wider mb-2.5 shadow-[2px_2px_0px_#1E293B]">
              <span>🗺️</span>
              <span>Hành Trình Food Tour</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#1E293B] tracking-tight">
              Lịch Trình Ẩm Thực & Bản Đồ Điểm Hẹn
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-600 font-semibold">
              {user
                ? `Chào ${displayName}, chọn một lịch trình để xem các điểm hẹn trên bản đồ.`
                : "Vui lòng đăng nhập để xem và quản lý danh sách lịch hẹn cá nhân của bạn."}
            </p>
          </div>

          {/* Action Button & Filter Tabs */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleOpenSmartTourModal}
              className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#1E293B] bg-[#FFEFEA] hover:bg-[#FFD9CF] px-4 py-2.5 text-xs sm:text-sm font-black text-[#FF5376] shadow-[3px_3px_0px_#1E293B] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all cursor-pointer"
            >
              <span>✨</span>
              <span>Lập Tour Hẹn Hò</span>
            </button>

            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#1E293B] bg-[#FF5376] px-4 py-2.5 text-xs sm:text-sm font-black text-white shadow-[3px_3px_0px_#1E293B] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all cursor-pointer"
            >
              <span>+</span>
              <span>Tạo Lịch Hẹn Mới</span>
            </button>

            {/* Quick Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1 rounded-2xl border-2 border-[#1E293B] bg-[#FFF5EF] p-1.5 shadow-[2px_2px_0px_#1E293B]">
              {filterTabs.map((tab) => {
                const isActive = filterStatus === tab.id

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleFilterChange(tab.id)}
                    className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer ${
                      isActive
                        ? "bg-[#FF5376] text-white border-2 border-[#1E293B] shadow-[2px_2px_0px_#1E293B]"
                        : "text-[#1E293B] hover:text-[#FF5376] hover:bg-white"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`inline-flex items-center justify-center px-2 py-0.2 text-[10.5px] leading-tight font-extrabold rounded-full border border-[#1E293B] ${
                        isActive
                          ? "bg-white text-[#1E293B]"
                          : "bg-white text-[#1E293B]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
        {user && (
          <div className="mt-5 space-y-3 border-t-2 border-slate-200 pt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <button type="button" aria-pressed={activeId === null} onClick={() => selectGroup(null)}
                className="rounded-xl border-2 border-slate-900 px-3 py-2 aria-pressed:bg-amber-200">
                Mọi lịch hẹn ({items.length})
              </button>
              {items.some(item => !item.itineraryId) && (
                <button type="button" aria-pressed={activeId === "single"} onClick={() => selectGroup("single")}
                  className="rounded-xl border-2 border-slate-900 px-3 py-2 aria-pressed:bg-amber-200">
                  Lịch hẹn lẻ
                </button>
              )}
              {days.length > 1 && (
                <select aria-label="Ngày đi" value={days.includes(day) ? day : ""} onChange={e => { setDay(e.target.value); setFilterStatus("all") }}
                  className="rounded-xl border-2 border-slate-900 bg-white px-3 py-2 sm:ml-auto">
                  <option value="">Tất cả ngày</option>
                  {days.map(date => <option key={date} value={date}>{date.split("-").reverse().join("/")}</option>)}
                </select>
              )}
            </div>
            <ItinerarySelectorBar itineraries={itineraries} activeItineraryId={activeId}
              onSelectItinerary={selectGroup} onOpenCreateModal={() => setCreating(true)} onOpenEditModal={setEditing} />
            {active?.description && <p className="text-sm text-slate-600">{active.description}</p>}
            {loadError && <p role="alert" className="text-sm font-bold text-rose-700">{loadError} <button className="underline" onClick={() => fetchUserSchedules()}>Thử lại</button></p>}
          </div>
        )}
      </div>

      <CreateItineraryModal isOpen={creating} onClose={() => setCreating(false)}
        onSuccess={group => refreshGroup(group.id)} />
      <EditItineraryModal isOpen={!!editing} itinerary={editing} onClose={() => setEditing(null)}
        onSuccess={group => refreshGroup(group.id)} onDeleteSuccess={() => refreshGroup(null)} />

      {/* 2-Column Content Layout: Map on Left (Sticky), Timeline on Right */}
      <div className="grid grid-cols-1 items-start gap-6 sm:gap-8 lg:grid-cols-12">
        {/* Cột trái (Sticky trên Desktop): Bản đồ vị trí tương tác */}
        <section className="lg:col-span-6 lg:sticky lg:top-24">
          <InteractiveMap
            homeCoordinate={currentCoordinate}
            userName={displayName}
            items={filteredItems}
            selectedScheduleId={selectedScheduleId}
            onSelectSchedule={handleSelectSchedule}
            isGPSLocation={isGPSLocation}
            locationAddress={locationAddress}
            accuracy={locationAccuracy}
            onLocateCurrentPosition={handleLocateCurrentPosition}
            isLocating={isLocating}
            locationError={locationError}
            onDismissError={() => setLocationError(null)}
          />
        </section>

        {/* Cột phải: Dòng thời gian lịch trình chi tiết hoặc Empty State nếu lịch trình trống */}
        <section className="lg:col-span-6">
          {loading && !schedules.length ? (
            <p role="status" className="rounded-2xl border-2 border-black bg-white p-6 font-bold">Đang tải lịch hẹn…</p>
          ) : schedules.length === 0 ? (
            <div className="rounded-3xl border-2 border-[#1E293B] bg-white p-6 sm:p-10 text-center shadow-[4px_4px_0px_#1E293B]">
              <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl border-2 border-[#1E293B] bg-[#FFF5EF] text-[#FF5376] shadow-[2px_2px_0px_#1E293B]">
                <span className="text-3xl">🍽️</span>
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-[#1E293B] tracking-tight">
                Chưa Có Lịch Hẹn Nào
              </h3>
              <p className="mx-auto mt-2 max-w-md text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
                {active ? "Thêm điểm hẹn đầu tiên vào lịch trình này." : "Thêm một điểm hẹn hoặc lập tour mới theo ngân sách của bạn."}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleOpenSmartTourModal}
                  className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#1E293B] bg-[#FFEFEA] hover:bg-[#FFD9CF] px-5 py-3 text-xs sm:text-sm font-black text-[#FF5376] shadow-[3px_3px_0px_#1E293B] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all cursor-pointer"
                >
                  <span className="text-base font-black">✨</span>
                  <span>Lập Tour Hẹn Hò Thông Minh</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#1E293B] bg-[#FF5376] hover:bg-[#ff3b65] px-5 py-3 text-xs sm:text-sm font-black text-white shadow-[3px_3px_0px_#1E293B] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all cursor-pointer"
                >
                  <span>+</span>
                  <span>Tạo Lịch Hẹn Đơn</span>
                </button>
              </div>
            </div>
          ) : (
            <ScheduleTimeline
              items={filteredItems}
              selectedScheduleId={selectedScheduleId}
              onSelectSchedule={handleSelectSchedule}
              onEditSchedule={handleEditSchedule}
              onDeleteSchedule={handleDeleteSchedule}
              filterLabel={filterLabelMap[filterStatus]}
            />
          )}
        </section>
      </div>

      {/* Modal Chỉnh Sửa Lịch Hẹn */}
      <EditScheduleModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false)
          setEditingSchedule(null)
        }}
        itineraries={itineraries}
        onSuccess={updated => {
          if (updated.itineraryId !== editingSchedule?.itineraryId) refreshGroup(updated.itineraryId || null)
          else void fetchUserSchedules()
        }}
        schedule={editingSchedule}
        places={places}
      />

      {/* Modal Tạo Lịch Hẹn Đơn */}
      <CreateScheduleModal
        defaultPlaceId={placeToAdd}
        defaultDate={days.includes(day) ? day : active?.startDate}
        isOpen={isModalOpen}
        onClose={() => { setPlaceToAdd(undefined); setIsModalOpen(false) }}
        itineraries={itineraries}
        defaultItineraryId={active?.id}
        onSuccess={id => refreshGroup(id || null)}
        places={places}
      />

      {/* Modal Lập Tour Hẹn Hò Thông Minh */}
      <SmartDateTourModal
        key={userId}
        appointments={items}
        isOpen={isTourModalOpen}
        onClose={() => setIsTourModalOpen(false)}
        onSuccess={id => refreshGroup(id || null)}
        places={places}
        userHomeCoordinate={isGPSLocation ? currentCoordinate : undefined}
      />
    </>
  )
}

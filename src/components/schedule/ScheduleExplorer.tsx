"use client"

import { useState, useMemo, useEffect, useCallback } from "react"
import InteractiveMap from "@/components/profile/InteractiveMap"
import ScheduleTimeline from "@/components/profile/ScheduleTimeline"
import CreateScheduleModal from "@/components/schedule/CreateScheduleModal"
import CreateItineraryModal from "@/components/schedule/CreateItineraryModal"
import EditItineraryModal from "@/components/schedule/EditItineraryModal"
import ItinerarySelectorBar from "@/components/schedule/ItinerarySelectorBar"
import SmartDateTourModal from "@/components/schedule/SmartDateTourModal"
import { useAuth } from "@/contexts/AuthContext"
import { supabase } from "@/lib/supabase/client"
import { getUserItineraries } from "@/services/itineraryClientService"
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
  Itinerary,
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
    latitude?: number
    longitude?: number
    image?: string
    badge?: string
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
  const { user, openAuthModal } = useAuth()

  // Danh sách lịch hẹn và lịch trình
  const [schedules, setSchedules] = useState<ScheduleItem[]>(initialSchedules)
  const [itineraries, setItineraries] = useState<Itinerary[]>([])
  const [activeItineraryId, setActiveItineraryId] = useState<string | null>(null)

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isCreateItinModalOpen, setIsCreateItinModalOpen] = useState(false)
  const [isEditItinModalOpen, setIsEditItinModalOpen] = useState(false)
  const [editingItinerary, setEditingItinerary] = useState<Itinerary | null>(null)
  const [isTourModalOpen, setIsTourModalOpen] = useState(false)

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
    const saved = getSavedUserLocation()
    if (saved && saved.isGPS) {
      setCurrentCoordinate({ lat: saved.lat, lng: saved.lng })
      setIsGPSLocation(true)
      setLocationAddress(saved.addressName)
      setLocationAccuracy(saved.accuracy)
    }
  }, [])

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

  // Tải lịch trình ẩm thực của người dùng
  const fetchItineraries = useCallback(async () => {
    if (!user) {
      setItineraries([])
      setActiveItineraryId(null)
      return
    }

    try {
      const list = await getUserItineraries(user.id)
      setItineraries(list)

      setActiveItineraryId((prev) => {
        if (prev && list.some((item) => item.id === prev)) {
          return prev
        }
        const defaultItin = list.find((item) => item.isDefault) || list[0]
        return defaultItin ? defaultItin.id : null
      })
    } catch (err) {
      console.error("[ScheduleExplorer] fetchItineraries error:", err)
    }
  }, [user])

  // Tải danh sách lịch hẹn của người dùng
  const fetchUserSchedules = useCallback(async () => {
    if (!user) {
      setSchedules([])
      setSelectedScheduleId(null)
      return
    }

    try {
      const { data, error } = await supabase
        .from("schedules")
        .select("*, places(*)")
        .eq("user_id", user.id)
        .order("scheduled_date", { ascending: true })

      if (!error && data) {
        const mapped = (data as unknown as ScheduleWithPlaceRow[]).map(
          mapRowToScheduleItem,
        )
        setSchedules(mapped)
      }
    } catch (err) {
      console.error("[ScheduleExplorer] fetch error:", err)
    }
  }, [user])

  useEffect(() => {
    fetchUserSchedules()
    fetchItineraries()
  }, [user, fetchUserSchedules, fetchItineraries])

  // Lấy thông tin lịch trình hiện tại đang được chọn
  const currentActiveItinerary = useMemo(() => {
    return itineraries.find((i) => i.id === activeItineraryId) || null
  }, [itineraries, activeItineraryId])

  // Lọc các chặng thuộc lịch trình đang được chọn
  const activeItinerarySchedules = useMemo(() => {
    if (!activeItineraryId || itineraries.length === 0) {
      return schedules
    }
    const isCurrentDefault = currentActiveItinerary?.isDefault
    return schedules.filter(
      (item) =>
        item.itineraryId === activeItineraryId ||
        (!item.itineraryId && isCurrentDefault),
    )
  }, [schedules, activeItineraryId, itineraries, currentActiveItinerary])

  // Đếm theo filter status trong phạm vi lịch trình đang chọn
  const schedulesCount = useMemo(() => {
    return {
      all: activeItinerarySchedules.length,
      upcoming: activeItinerarySchedules.filter((item) => item.status === "upcoming").length,
      completed: activeItinerarySchedules.filter((item) => item.status === "completed").length,
    }
  }, [activeItinerarySchedules])

  // Lọc theo trạng thái Tất cả / Sắp tới / Đã ghé
  const filteredItems = useMemo(() => {
    if (filterStatus === "upcoming") {
      return activeItinerarySchedules.filter((item) => item.status === "upcoming")
    }

    if (filterStatus === "completed") {
      return activeItinerarySchedules.filter((item) => item.status === "completed")
    }

    return activeItinerarySchedules
  }, [filterStatus, activeItinerarySchedules])

  // Đồng bộ selectedScheduleId khi filteredItems thay đổi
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

    const newItems = activeItinerarySchedules.filter((item) => {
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

  const handleSelectItinerary = (id: string) => {
    setActiveItineraryId(id)
  }

  const handleOpenCreateModal = () => {
    if (!user) {
      openAuthModal("login")
      return
    }
    setIsModalOpen(true)
  }

  const handleOpenCreateItinerary = () => {
    if (!user) {
      openAuthModal("login")
      return
    }
    setIsCreateItinModalOpen(true)
  }

  const handleOpenEditItinerary = (itinerary: Itinerary) => {
    setEditingItinerary(itinerary)
    setIsEditItinModalOpen(true)
  }

  const handleOpenSmartTourModal = () => {
    if (!user) {
      openAuthModal("login")
      return
    }
    setIsTourModalOpen(true)
  }

  const handleItineraryCreated = (newItin: Itinerary) => {
    setItineraries((prev) => [newItin, ...prev])
    setActiveItineraryId(newItin.id)
    fetchItineraries()
    fetchUserSchedules()
  }

  const handleItineraryUpdated = (updated: Itinerary) => {
    setItineraries((prev) =>
      prev.map((i) => (i.id === updated.id ? { ...i, ...updated } : i)),
    )
    fetchItineraries()
  }

  const handleItineraryDeleted = (deletedId: string) => {
    setItineraries((prev) => {
      const remaining = prev.filter((i) => i.id !== deletedId)
      if (activeItineraryId === deletedId) {
        const nextActive = remaining.find((i) => i.isDefault) || remaining[0]
        setActiveItineraryId(nextActive ? nextActive.id : null)
      }
      return remaining
    })
    fetchItineraries()
    fetchUserSchedules()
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
                ? `Chào ${userProfile.name}, đây là danh sách điểm hẹn ẩm thực cá nhân của bạn.`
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
            <div className="inline-flex items-center gap-1 rounded-full border-2 border-[#1E293B] bg-[#FFF5EF] p-1.5 shadow-[2px_2px_0px_#1E293B]">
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

        {/* Itinerary Selector Bar */}
        {user && (
          <div className="mt-6 pt-5 border-t-2 border-[#1E293B]/10">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <span>📋</span>
                <span>Danh sách lịch trình ({itineraries.length}):</span>
              </span>
            </div>
            <ItinerarySelectorBar
              itineraries={itineraries}
              activeItineraryId={activeItineraryId}
              onSelectItinerary={handleSelectItinerary}
              onOpenCreateModal={handleOpenCreateItinerary}
              onOpenEditModal={handleOpenEditItinerary}
            />
          </div>
        )}
      </div>

      {/* 2-Column Content Layout: Map on Left (Sticky), Timeline on Right */}
      <div className="grid grid-cols-1 items-start gap-6 sm:gap-8 lg:grid-cols-12">
        {/* Cột trái (Sticky trên Desktop): Bản đồ vị trí tương tác */}
        <section className="lg:col-span-6 lg:sticky lg:top-24">
          <InteractiveMap
            homeCoordinate={currentCoordinate}
            userName={userProfile.name}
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
          {activeItinerarySchedules.length === 0 ? (
            <div className="rounded-3xl border-2 border-[#1E293B] bg-white p-6 sm:p-10 text-center shadow-[4px_4px_0px_#1E293B]">
              <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl border-2 border-[#1E293B] bg-[#FFF5EF] text-[#FF5376] shadow-[2px_2px_0px_#1E293B]">
                <span className="text-3xl">🍽️</span>
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-[#1E293B] tracking-tight">
                Lịch Trình Chưa Có Điểm Hẹn Nào
              </h3>
              <p className="mx-auto mt-2 max-w-md text-xs sm:text-sm font-medium text-slate-600">
                {currentActiveItinerary
                  ? `Lịch trình "${currentActiveItinerary.title}" hiện chưa có chặng dừng nào.`
                  : "Lịch trình hiện tại chưa có điểm hẹn ẩm thực nào."}{" "}
                Hãy thêm những quán ăn, quán cà phê hoặc điểm dừng chân đầu tiên cho lịch trình này!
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
                  className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#1E293B] bg-[#FF5376] px-5 py-3 text-xs sm:text-sm font-black text-white shadow-[3px_3px_0px_#1E293B] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all cursor-pointer"
                >
                  <span className="text-base font-black">+</span>
                  <span>Thêm Điểm Hẹn Đầu Tiên</span>
                </button>
              </div>
            </div>
          ) : (
            <ScheduleTimeline
              items={filteredItems}
              selectedScheduleId={selectedScheduleId}
              onSelectSchedule={handleSelectSchedule}
              filterLabel={filterLabelMap[filterStatus]}
            />
          )}
        </section>
      </div>

      {/* Modal Tạo Lịch Hẹn */}
      <CreateScheduleModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          fetchUserSchedules()
          fetchItineraries()
        }}
        places={places}
        itineraries={itineraries}
        defaultItineraryId={activeItineraryId || undefined}
      />

      {/* Modal Tạo Lịch Trình Mới */}
      <CreateItineraryModal
        isOpen={isCreateItinModalOpen}
        onClose={() => setIsCreateItinModalOpen(false)}
        onSuccess={handleItineraryCreated}
      />

      {/* Modal Chỉnh Sửa / Cài Đặt Lịch Trình */}
      <EditItineraryModal
        isOpen={isEditItinModalOpen}
        onClose={() => {
          setIsEditItinModalOpen(false)
          setEditingItinerary(null)
        }}
        itinerary={editingItinerary}
        onSuccess={handleItineraryUpdated}
        onDeleteSuccess={handleItineraryDeleted}
      />

      {/* Modal Lập Tour Hẹn Hò Thông Minh */}
      <SmartDateTourModal
        isOpen={isTourModalOpen}
        onClose={() => setIsTourModalOpen(false)}
        onSuccess={(newItineraryId) => {
          setActiveItineraryId(newItineraryId)
          fetchItineraries()
          fetchUserSchedules()
        }}
        places={places}
        userHomeCoordinate={currentCoordinate}
      />
    </>
  )
}

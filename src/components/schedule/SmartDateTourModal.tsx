"use client"

import { useState, useEffect, useRef } from "react"
import dynamic from "next/dynamic"
import { useAuth } from "@/contexts/AuthContext"
import { useFavorites } from "@/contexts/FavoritesContext"
import type { ScheduleItem } from "@/types/profile"
import { buildTourSchedule, localDate, overlappingAppointments } from "@/services/tourSchedule"
import { tourWindow, checkTourHours } from "@/services/tourHours"
import { normalizeVietnamese } from "@/utils/vietnameseSearch"
import { useCouple } from "@/hooks/useCouple"
import {
  requestCurrentPosition,
  reverseGeocodeOsm,
  getDistrictCoordinates,
} from "@/utils/geolocation"
import { createItinerary } from "@/services/itineraryClientService"
import {
  createBatchSchedulesInDb,
} from "@/services/scheduleClientService"
import { planFullTour } from "@/services/tourRoutingService"
import { suggestTourByBudget, makeTourStop, type PlaceForSuggest } from "@/services/tourBudgetSuggester"
import type {
  TourOrigin,
  LoverInfo,
  TourStop,
  TourVehicleConfig,
  TourCalculationResult,
  DateTourVibe,
} from "@/types/tourPlanner"
import type { TourRouteMiniMapProps } from "./TourRouteMiniMap"

const DynamicTourRouteMiniMap = dynamic<TourRouteMiniMapProps>(
  () => import("./TourRouteMiniMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[320px] rounded-xl border-2 border-black bg-rose-50 flex flex-col items-center justify-center font-bold text-slate-700 animate-pulse">
        <span>🗺️ Đang chuẩn bị bản đồ lộ trình...</span>
      </div>
    ),
  },
)

export interface SmartDateTourModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (itineraryId?: string) => void
  appointments?: ScheduleItem[]
  places: PlaceForSuggest[]
  userHomeCoordinate?: { lat: number; lng: number; addressName?: string }
}

export default function SmartDateTourModal({
  isOpen,
  onClose,
  onSuccess,
  appointments = [],
  places,
  userHomeCoordinate,
}: SmartDateTourModalProps) {
  const { user, profile, openAuthModal } = useAuth()
  const { couple } = useCouple()
  const { favorites } = useFavorites()
  const [preferSaved, setPreferSaved] = useState(false)
  const [autoOrder, setAutoOrder] = useState(true)
  const body = useRef<HTMLDivElement>(null)
  const pendingGroup = useRef<{ key: string; id: string } | null>(null)

  // Trạng thái từng bước Wizard (1 -> 2 -> 3 -> 4)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)

  // Bước 1: Điểm xuất phát & Người thương & Phương tiện
  const [origin, setOrigin] = useState<TourOrigin>(() => ({
    type: "saved_home",
    coordinate: userHomeCoordinate || { lat: 10.7769, lng: 106.7009 },
    addressName: userHomeCoordinate?.addressName || "Quận 1, TP. Hồ Chí Minh",
  }))
  const [isLocatingOrigin, setIsLocatingOrigin] = useState(false)
  const [isLocatingPartnerGPS, setIsLocatingPartnerGPS] = useState(false)

  const [lover, setLover] = useState<LoverInfo>(() => ({
    isWithLover: false,
    partnerName: "",
    partnerAvatar: "",
    pickupCoordinate: { lat: 10.782, lng: 106.698 },
    pickupAddress: "Quận 3, TP. Hồ Chí Minh",
    dropoffCoordinate: { lat: 10.782, lng: 106.698 },
    dropoffAddress: "Quận 3, TP. Hồ Chí Minh",
  }))

  const [vehicleConfig, setVehicleConfig] = useState<TourVehicleConfig>({
    vehicleType: "motorbike",
    vehicleCount: 1,
    passengerCount: 2,
    fuelConsumptionPer100km: 2.2,
    fuelPricePerLiter: 23000,
  })

  // Bước 2: Điểm dừng ẩm thực & Món ăn
  const [selectedStops, setSelectedStops] = useState<TourStop[]>([])
  const [searchPlaceText, setSearchPlaceText] = useState("")
  const [selectedPlaceIdToAdd, setSelectedPlaceIdToAdd] = useState("")

  // Trạng thái Đề xuất theo ngân sách (Budget Suggester)
  const [budget, setBudget] = useState<number>(500000)
  const [vibe, setVibe] = useState<DateTourVibe>("classic_combo")
  const [preferredArea, setPreferredArea] = useState<string>("near_me")
  const [shuffleSeed, setShuffleSeed] = useState<number>(0)
  const [suggestionSummary, setSuggestionSummary] = useState<string>("")

  // Bước 3: Tính toán & Tối ưu lộ trình
  const [isCalculating, setIsCalculating] = useState(false)
  const [calculationResult, setCalculationResult] =
    useState<TourCalculationResult | null>(null)

  // Bước 4: Lưu lịch trình
  const [tourTitle, setTourTitle] = useState("")
  const [scheduledDate, setScheduledDate] = useState(() => localDate())
  const [startTimeSlot, setStartTimeSlot] = useState("18:00")
  const [isSaving, setIsSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")
  const [returnBy, setReturnBy] = useState("")
  const timeWindow = tourWindow(startTimeSlot, returnBy)
  const timing = calculationResult && timeWindow && checkTourHours(calculationResult, timeWindow)
  const checkTime = () => {
    if (scheduledDate && timeWindow) return true
    setErrorMsg("Hãy chọn ngày đi, giờ đi và giờ về khác giờ đi nếu có.")
    return false
  }

  const schedule = calculationResult && buildTourSchedule(calculationResult, scheduledDate, startTimeSlot)
  const conflicts = step === 4 && calculationResult && schedule ? overlappingAppointments(appointments, scheduledDate, startTimeSlot, calculationResult.totalActivityMinutes + calculationResult.totalDurationMinutes) : []
  const foodTotal = selectedStops.reduce((sum, stop) =>
    sum + (stop.estimatedCostPerPerson ?? 55000) * vehicleConfig.passengerCount, 0)

  useEffect(() => {
    body.current?.scrollTo({ top: 0 })
  }, [step, errorMsg])

  useEffect(() => {
    setSuggestionSummary("")
  }, [budget, vibe, preferredArea, preferSaved, vehicleConfig, origin, lover, scheduledDate, startTimeSlot, returnBy])

  // Khởi tạo thông tin người thương nếu có
  useEffect(() => {
    if (couple?.partner && step === 1) {
      const p = couple.partner
      const pName = p.display_name || "Người thương"
      const pAvatar = p.avatar_url || ""
      const pAddress = p.location_name || ""
      const pLat = p.latitude ? Number(p.latitude) : null
      const pLng = p.longitude ? Number(p.longitude) : null

      setLover((prev) => {
        const next: LoverInfo = {
          ...prev,
          partnerName: pName,
          partnerAvatar: pAvatar,
        }

        if (pAddress) {
          next.pickupAddress = pAddress
          next.dropoffAddress = pAddress
        }

        if (pLat && pLng) {
          next.pickupCoordinate = {
            lat: pLat,
            lng: pLng,
          }
          next.dropoffCoordinate = {
            lat: pLat,
            lng: pLng,
          }
        } else if (pAddress) {
          const resolved = getDistrictCoordinates(pAddress)
          next.pickupCoordinate = resolved
          next.dropoffCoordinate = resolved
        }

        return next
      })
    }
  }, [couple?.partner?.id])

  // Cập nhật vị trí xuất phát mặc định từ profile hoặc props
  useEffect(() => {
    if (userHomeCoordinate?.addressName) {
      setOrigin({ type: "saved_home", coordinate: userHomeCoordinate, addressName: userHomeCoordinate.addressName })
    } else if (profile?.latitude && profile?.longitude) {
      setOrigin({
        type: "saved_home",
        coordinate: {
          lat: Number(profile.latitude),
          lng: Number(profile.longitude),
        },
        addressName: profile.location_name || "Vị trí đã lưu của bạn",
      })
    } else if (userHomeCoordinate) {
      setOrigin({
        type: "saved_home",
        coordinate: userHomeCoordinate,
        addressName:
          userHomeCoordinate.addressName || "Điểm xuất phát của bạn",
      })
    }
  }, [profile?.latitude, profile?.longitude, profile?.location_name, userHomeCoordinate])

  // Reset form khi mở modal
  useEffect(() => {
    if (isOpen) {
      setStep(1)
      setErrorMsg("")
      setTourTitle("")
      setScheduledDate(localDate())
      setReturnBy("")
      setCalculationResult(null)
      setSearchPlaceText("")
      setSelectedPlaceIdToAdd("")
      setSelectedStops([])
      setSuggestionSummary("")
      setShuffleSeed(0)
      setAutoOrder(true)
      pendingGroup.current = null
    }
  }, [isOpen])

  // Đóng modal khi nhấn Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isSaving && !isCalculating) {
        onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, isSaving, isCalculating, onClose])

  if (!isOpen) return null

  // 1. Xử lý định vị GPS cho điểm xuất phát
  const handleLocateOrigin = async () => {
    setIsLocatingOrigin(true)
    setErrorMsg("")
    try {
      const pos = await requestCurrentPosition()
      const lat = pos.coords.latitude
      const lng = pos.coords.longitude
      const geo = await reverseGeocodeOsm(lat, lng)

      setOrigin({
        type: "current_gps",
        coordinate: { lat, lng },
        addressName: geo.addressName || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      })
    } catch {
      setErrorMsg("Không thể truy cập GPS vị trí của bạn.")
    } finally {
      setIsLocatingOrigin(false)
    }
  }

  // 1.1. Xử lý định vị GPS cho người thương
  const handleLocatePartnerGPS = async () => {
    setIsLocatingPartnerGPS(true)
    setErrorMsg("")
    try {
      const pos = await requestCurrentPosition()
      const lat = pos.coords.latitude
      const lng = pos.coords.longitude
      const geo = await reverseGeocodeOsm(lat, lng)

      setLover((prev) => ({
        ...prev,
        pickupAddress: geo.addressName || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        dropoffAddress: geo.addressName || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        pickupCoordinate: { lat, lng },
        dropoffCoordinate: { lat, lng },
      }))
    } catch {
      setErrorMsg("Không thể truy cập GPS vị trí cho người thương.")
    } finally {
      setIsLocatingPartnerGPS(false)
    }
  }

  // 1.2. Đồng bộ vị trí đã lưu từ hồ sơ người thương
  const handleSyncPartnerSavedLocation = () => {
    if (!couple?.partner) return
    const p = couple.partner
    const pAddress = p.location_name || ""
    const pLat = p.latitude ? Number(p.latitude) : null
    const pLng = p.longitude ? Number(p.longitude) : null

    const coord =
      pLat && pLng
        ? { lat: pLat, lng: pLng }
        : getDistrictCoordinates(pAddress || "Quận 3, TP. Hồ Chí Minh")

    setLover((prev) => ({
      ...prev,
      partnerName: p.display_name || prev.partnerName,
      partnerAvatar: p.avatar_url || prev.partnerAvatar,
      pickupAddress: pAddress || prev.pickupAddress,
      dropoffAddress: pAddress || prev.dropoffAddress,
      pickupCoordinate: coord,
      dropoffCoordinate: coord,
    }))
  }

  // 2. Thêm quán ăn vào tour
  const handleAddStop = () => {
    const place = filteredPlaces.find((p) => p.id === selectedPlaceIdToAdd) || filteredPlaces[0]
    if (!place) return

    if (selectedStops.some((s) => s.placeId === place.id)) {
      setErrorMsg("Quán ăn này đã có trong lộ trình của bạn!")
      return
    }

    const newStop = makeTourStop(place)
    if (!newStop) {
      setErrorMsg("Quán chưa có tọa độ để tính đường đi. Hãy chọn quán khác.")
      return
    }
    setSuggestionSummary("")
    setSelectedPlaceIdToAdd("")
    setSelectedStops((prev) => [...prev, newStop])
    setErrorMsg("")
  }

  function updateStop(index: number, patch: Partial<TourStop>) {
    setSelectedStops(prev => prev.map((stop, i) => i === index ? { ...stop, ...patch } : stop))
    setSuggestionSummary("")
  }

  function moveStop(index: number, offset: number) {
    setSelectedStops(prev => {
      const next = [...prev]
      next.splice(index + offset, 0, ...next.splice(index, 1))
      return next
    })
    setAutoOrder(false)
    setSuggestionSummary("")
  }

  // 3. Xóa quán ăn khỏi tour
  const handleRemoveStop = (placeId: string) => {
    setSuggestionSummary("")
    setSelectedStops((prev) => prev.filter((s) => s.placeId !== placeId))
  }

  // 4. Toggle món ăn trong 1 quán
  const handleToggleDish = (placeId: string, dishName: string) => {
    setSelectedStops((prev) =>
      prev.map((stop) => {
        if (stop.placeId !== placeId) return stop
        const exists = stop.selectedDishes.includes(dishName)
        const updatedDishes = exists
          ? stop.selectedDishes.filter((d) => d !== dishName)
          : [...stop.selectedDishes, dishName]
        return { ...stop, selectedDishes: updatedDishes }
      }),
    )
  }

  // 5. Thêm món ăn tùy chỉnh bằng tay
  const handleAddCustomDish = (placeId: string, dishName: string) => {
    const trimmed = dishName.trim()
    if (!trimmed) return
    setSelectedStops((prev) =>
      prev.map((stop) => {
        if (stop.placeId !== placeId) return stop
        if (stop.selectedDishes.includes(trimmed)) return stop
        return { ...stop, selectedDishes: [...stop.selectedDishes, trimmed] }
      }),
    )
  }

  // Tự động đề xuất lịch trình theo ngân sách (Smart Budget Suggester)
  const handleAutoSuggest = (offset = 0) => {
    if (!checkTime() || !timeWindow) return
    const nextSeed = offset ? shuffleSeed + offset : 0
    setShuffleSeed(nextSeed)

    const userAnchorCoord = lover.isWithLover
      ? lover.pickupCoordinate
      : origin.coordinate

    const result = suggestTourByBudget({
      places,
      budget,
      vibe,
      userCoord: userAnchorCoord,
      origin: origin.coordinate,
      dropoff: lover.isWithLover ? lover.dropoffCoordinate : origin.coordinate,
      vehicle: vehicleConfig,
      favoriteIds: preferSaved ? favorites.map(item => item.place_id) : [],
      passengerCount: vehicleConfig.passengerCount || 2,
      seed: nextSeed,
      preferredArea,
      window: timeWindow,
    })

    if (result.stops.length > 0) {
      setSelectedStops(result.stops)
      setSuggestionSummary(result.summaryText)
      setErrorMsg("")
    } else {
      setSuggestionSummary("")
      setErrorMsg(result.summaryText)
    }
  }

  // 6. Xử lý chuyển sang Bước 3 và tính toán tối ưu
  const handleProceedToStep3 = async () => {
    if (!checkTime() || !timeWindow) return
    if (selectedStops.length === 0) {
      setErrorMsg("Vui lòng chọn ít nhất 1 quán ăn cho tour hẹn hò!")
      return
    }

    setErrorMsg("")
    setCalculationResult(null)
    setIsCalculating(true)
    setStep(3)

    try {
      const result = await planFullTour(
        origin,
        lover,
        selectedStops,
        vehicleConfig,
        autoOrder,
        timeWindow,
      )
      setCalculationResult(result)
    } catch (err) {
      console.error("[SmartDateTourModal] calculation error:", err)
      setErrorMsg("Đã xảy ra lỗi khi tính toán lộ trình. Vui lòng thử lại.")
    } finally {
      setIsCalculating(false)
    }
  }

  // 7. Xử lý Lưu lịch trình vào Supabase (Bước 4)
  const handleSaveTour = async () => {
    if (!user) {
      openAuthModal("login")
      return
    }

    if (!calculationResult || !schedule || !schedule.stops.length) {
      setErrorMsg("Hãy kiểm tra ngày và giờ khởi hành.")
      return
    }

    if (!timing) return
    if (!timing.fits && !window.confirm("Tour có điểm ngoài giờ mở cửa hoặc về trễ. Bạn vẫn muốn lưu lịch này?")) return
    if (conflicts.length && !window.confirm("Tour trùng giờ với lịch hẹn đã có. Bạn vẫn muốn lưu?")) return
    setIsSaving(true)
    setErrorMsg("")

    try {
      const group = {
        userId: user.id,
        title: tourTitle.trim() || "Food Tour · " + scheduledDate.split("-").reverse().join("/"),
        description: [
          schedule.stops.length + " điểm",
          vehicleConfig.passengerCount + " người",
          calculationResult.totalDistanceKm + " km",
          "Dự kiến " + calculationResult.totalEstimatedCost.toLocaleString("vi-VN") + "đ (gồm xăng)",
        ].join(" · "),
        startDate: scheduledDate,
        endDate: schedule.finish.date,
      }
      const key = JSON.stringify(group)
      if (pendingGroup.current?.key !== key) {
        const created = await createItinerary(group)
        if (!created.success || !created.data) throw new Error(created.error || "Không tạo được lịch trình.")
        pendingGroup.current = { key, id: created.data.id }
      }
      const newItineraryId = pendingGroup.current.id
      const schedulePayloads = schedule.stops.map(({ stop, scheduledDate, timeSlot }, index) => ({
        userId: user.id,
        itineraryId: newItineraryId,
        placeId: stop.placeId,
        scheduledDate,
        timeSlot,
        partySize: vehicleConfig.passengerCount,
        notes: [
          "Điểm " + (index + 1) + "/" + schedule.stops.length,
          stop.selectedDishes.join(", "),
          (stop.estimatedCostPerPerson ?? 55000).toLocaleString("vi-VN") + "đ/người",
          stop.customNotes,
        ].filter(Boolean).join(" · "),
        status: "confirmed" as const,
      }))


      const batchRes = await createBatchSchedulesInDb(schedulePayloads)
      if (!batchRes.success) {
        throw new Error(batchRes.error || "Không thể lưu các điểm hẹn.")
      }

      // Hoàn tất thành công
      onSuccess(newItineraryId)
      onClose()
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi lưu tour."
      setErrorMsg(msg)
    } finally {
      setIsSaving(false)
    }
  }

  const query = normalizeVietnamese(searchPlaceText.trim())
  const filteredPlaces = places.filter(p => !selectedStops.some(s => s.placeId === p.id) &&
    (!query || normalizeVietnamese([p.name, p.district, p.address].join(" ")).includes(query)),
  )

  const timingPanel = timing && schedule && (
    <div className="rounded-xl border border-slate-800 bg-white p-4 text-xs font-semibold">
      <div className="flex flex-wrap justify-between gap-1 font-black">
        <h4>Giờ ghé quán dự kiến</h4>
        <span>Về lúc {schedule.finish.time}{schedule.finish.date !== scheduledDate && " · " + schedule.finish.date.split("-").reverse().join("/")}</span>
      </div>
      <ol className="mt-2 divide-y divide-slate-200">
        {schedule.stops.map(({ stop, scheduledDate: date, timeSlot }, idx) => (
          <li key={stop.placeId} className="flex flex-wrap justify-between gap-1 py-2">
            <span>{idx + 1}. {stop.placeName}</span>
            <span className="tabular-nums">{date !== scheduledDate && date.split("-").reverse().join("/") + " · "}{timeSlot}</span>
            <span className={"w-full " + (timing.visits[idx] === "closed" ? "text-rose-800" : timing.visits[idx] === "open" ? "text-emerald-800" : "text-amber-800")}>
              {timing.visits[idx] === "unknown" ? "Cần xác nhận giờ mở cửa" :
                timing.visits[idx] === "open" ? "Trong giờ mở cửa" : "Ngoài giờ mở cửa hoặc không đủ thời gian"}
              {stop.hours && " · " + stop.hours}
            </span>
          </li>
        ))}
      </ol>
      {timing.overtime > 0 && <p role="alert" className="mt-2 text-rose-800">Về trễ {timing.overtime} phút so với giờ mong muốn ({returnBy}).</p>}
      {!timing.fits && <button type="button" disabled={isSaving} className="mt-2 font-black underline" onClick={() => setStep(2)}>Đổi giờ hoặc điều chỉnh điểm dừng</button>}
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl bg-white border-2 sm:border-3 border-black shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] overflow-hidden">
        {/* Header Modal */}
        <div className="px-5 py-4 border-b-2 border-black bg-[#FFEFEA] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex items-center justify-center size-9 rounded-xl bg-[#FF5376] text-white border-2 border-black font-black text-lg shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
              ✨
            </span>
            <div>
              <h3 className="text-base sm:text-lg font-black text-[#1E293B]">
                Lập Tour Hẹn Hò & Food Tour Thông Minh
              </h3>
              <p className="text-xs text-slate-600 font-medium">
                Chọn quán, dự tính chi phí và sắp xếp giờ đến từng điểm
              </p>
            </div>
          </div>

          <button
            aria-label="Đóng cửa sổ lập tour"
            disabled={isSaving || isCalculating}
            onClick={onClose}
            className="size-8 rounded-lg border-2 border-black bg-white flex items-center justify-center font-bold text-slate-700 hover:bg-slate-100 transition shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5"
          >
            ✕
          </button>
        </div>

        {/* Stepper Tabs Bar */}
        <div className="grid grid-cols-4 border-b-2 border-black bg-slate-50 text-xs font-bold divide-x-2 divide-black">
          <div
            className={`py-2 px-2 text-center flex items-center justify-center gap-1.5 ${
              step === 1 ? "bg-[#FF5376] text-white" : "text-slate-600"
            }`}
          >
            <span>1. Khởi Hành</span>
          </div>
          <div
            className={`py-2 px-2 text-center flex items-center justify-center gap-1.5 ${
              step === 2 ? "bg-[#FF5376] text-white" : "text-slate-600"
            }`}
          >
            <span>2. Quán & Món</span>
          </div>
          <div
            className={`py-2 px-2 text-center flex items-center justify-center gap-1.5 ${
              step === 3 ? "bg-[#FF5376] text-white" : "text-slate-600"
            }`}
          >
            <span>3. Tối Ưu Lộ Trình</span>
          </div>
          <div
            className={`py-2 px-2 text-center flex items-center justify-center gap-1.5 ${
              step === 4 ? "bg-[#FF5376] text-white" : "text-slate-600"
            }`}
          >
            <span>4. Hoàn Tất</span>
          </div>
        </div>

        {/* Modal Body Content */}
        <div ref={body} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {errorMsg && (
            <div role="alert" className="p-3 rounded-xl border-2 border-red-500 bg-red-50 text-red-800 text-xs font-bold flex items-center gap-2">
              <span>⚠️</span>
              <span>{errorMsg}</span>
            </div>
          )}

          {/* BƯỚC 1: KHỞI HÀNH & BẠN ĐỒNG HÀNH */}
          {step === 1 && (
            <div className="space-y-5">
              {/* Điểm xuất phát của bạn */}
              <div className="p-4 rounded-xl border-2 border-black bg-[#FFFBF8] shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                    <span>🏠</span> Nơi Xuất Phát Của Bạn
                  </label>
                  <button
                    type="button"
                    onClick={handleLocateOrigin}
                    disabled={isLocatingOrigin}
                    className="px-2.5 py-1 text-xs font-bold rounded-lg border-2 border-black bg-emerald-300 hover:bg-emerald-400 text-slate-900 transition flex items-center gap-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5"
                  >
                    {isLocatingOrigin ? "Đang dò GPS..." : "📍 Lấy GPS hiện tại"}
                  </button>
                </div>

                <input
                  type="text"
                  value={origin.addressName}
                  onChange={(e) => {
                    const text = e.target.value
                    const resolved = getDistrictCoordinates(text)
                    setOrigin((prev) => ({
                      ...prev,
                      type: "custom_address",
                      addressName: text,
                      coordinate: resolved,
                    }))
                  }}
                  placeholder="Nhập quận hoặc chọn GPS..."
                  className="w-full px-3.5 py-2.5 text-sm font-semibold rounded-lg border-2 border-black bg-white focus:outline-hidden focus:ring-2 focus:ring-[#FF5376]"
                />
              </div>

              {origin.type === "custom_address" && <p className="text-xs font-semibold text-amber-900">
                Địa chỉ nhập tay dùng tọa độ gần đúng theo khu vực. Chọn GPS để xác định điểm xuất phát chính xác hơn.
              </p>}

              {/* Tùy chọn đi cùng người thương */}
              <div className="p-4 rounded-xl border-2 border-black bg-[#FFF0F3] shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-3">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={lover.isWithLover}
                    onChange={(e) =>
                      setLover((prev) => ({
                        ...prev,
                        isWithLover: e.target.checked,
                      }))
                    }
                    className="size-5 rounded border-2 border-black accent-[#FF5376]"
                  />
                  <span className="text-sm font-black text-rose-900">
                    Đi cùng người thương ❤️ (Đưa đón tận nơi)
                  </span>
                </label>

                {lover.isWithLover && (
                  <div className="pt-2 border-t border-rose-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Tên bạn đồng hành / Người thương
                        </label>
                        <input
                          type="text"
                          value={lover.partnerName || ""}
                          onChange={(e) =>
                            setLover((prev) => ({
                              ...prev,
                              partnerName: e.target.value,
                            }))
                          }
                          placeholder="Ví dụ: Bé Yêu, Em Thương..."
                          className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-bold text-slate-700">
                            Địa chỉ đón (Nhà người thương)
                          </label>
                          <div className="flex items-center gap-1.5">
                            {couple?.partner && (
                              <button
                                type="button"
                                onClick={handleSyncPartnerSavedLocation}
                                className="px-2 py-0.5 text-[10.5px] font-bold rounded-md border border-black bg-rose-100 hover:bg-rose-200 text-rose-900 transition shadow-[1px_1px_0px_#1E293B] cursor-pointer"
                                title="Đồng bộ vị trí từ hồ sơ người thương"
                              >
                                📍 Lấy hồ sơ
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleLocatePartnerGPS}
                              disabled={isLocatingPartnerGPS}
                              className="px-2 py-0.5 text-[10.5px] font-bold rounded-md border border-black bg-emerald-200 hover:bg-emerald-300 text-emerald-900 transition shadow-[1px_1px_0px_#1E293B] cursor-pointer"
                              title="Dò vị trí GPS hiện tại"
                            >
                              {isLocatingPartnerGPS ? "Dò..." : "📍 Dò GPS"}
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={lover.pickupAddress}
                          onChange={(e) => {
                            const val = e.target.value
                            const resolved = getDistrictCoordinates(val)
                            setLover((prev) => ({
                              ...prev,
                              pickupAddress: val,
                              dropoffAddress: val,
                              pickupCoordinate: resolved,
                              dropoffCoordinate: resolved,
                            }))
                          }}
                          placeholder="Địa chỉ nhà người thương..."
                          className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                        />
                        {/* Gợi ý khu vực nhanh */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          <span className="text-[10px] text-slate-500 font-bold">Khu vực nhanh:</span>
                          {["Dĩ An", "Quận 1", "Quận 3", "Bình Thạnh", "Phú Nhuận", "Quận 7", "Thủ Đức"].map((dist) => (
                            <button
                              key={dist}
                              type="button"
                              onClick={() => {
                                const resolved = getDistrictCoordinates(dist)
                                setLover((prev) => ({
                                  ...prev,
                                  pickupAddress: `${dist}, TP. Hồ Chí Minh`,
                                  dropoffAddress: `${dist}, TP. Hồ Chí Minh`,
                                  pickupCoordinate: resolved,
                                  dropoffCoordinate: resolved,
                                }))
                              }}
                              className="px-1.5 py-0.5 text-[10.5px] font-bold rounded border border-black bg-white hover:bg-rose-100 text-slate-700 shadow-[1px_1px_0px_#1E293B] transition cursor-pointer"
                            >
                              {dist}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Hiển thị tọa độ đã nhận diện */}
                    {lover.pickupCoordinate && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-700 font-bold bg-white/80 px-2.5 py-1.5 rounded-lg border border-rose-300">
                        <span className="text-emerald-600 font-black">✓ Đã xác định vị trí đón:</span>
                        <span className="text-rose-700 font-black truncate">{lover.pickupAddress}</span>
                        <span className="text-[10px] text-slate-400 font-mono ml-auto shrink-0">
                          ({lover.pickupCoordinate.lat.toFixed(4)}, {lover.pickupCoordinate.lng.toFixed(4)})
                        </span>
                      </div>
                    )}

                    <p className="text-[11px] text-rose-700 font-medium italic">
                      💡 Sau khi đi hết các quán ăn, lộ trình sẽ tự động đưa
                      người thương về nhà trước rồi bạn mới về lại nhà mình!
                    </p>
                  </div>
                )}
              </div>

              {/* Cấu hình phương tiện & Số người */}
              <div className="p-4 rounded-xl border-2 border-black bg-amber-50 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-3">
                <label className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                  <span>🛵</span> Phương Tiện & Số Lượng
                </label>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Loại xe
                    </label>
                    <select
                      value={vehicleConfig.vehicleType}
                      onChange={(e) => {
                        const vType = e.target.value as "motorbike" | "car"
                        setVehicleConfig((prev) => ({
                          ...prev,
                          vehicleType: vType,
                          fuelConsumptionPer100km:
                            vType === "motorbike" ? 2.2 : 8.0,
                        }))
                      }}
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                    >
                      <option value="motorbike">Xe máy</option>
                      <option value="car">Ô tô</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Số xe
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={vehicleConfig.vehicleCount}
                      onChange={(e) =>
                        setVehicleConfig((prev) => ({
                          ...prev,
                          vehicleCount: Math.max(
                            1,
                            parseInt(e.target.value, 10) || 1,
                          ),
                        }))
                      }
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Số người đi
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={vehicleConfig.passengerCount}
                      onChange={(e) =>
                        setVehicleConfig((prev) => ({
                          ...prev,
                          passengerCount: Math.max(
                            1,
                            parseInt(e.target.value, 10) || 1,
                          ),
                        }))
                      }
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Giá xăng (đ/L)
                    </label>
                    <input
                      type="number"
                      step={500}
                      value={vehicleConfig.fuelPricePerLiter}
                      onChange={(e) =>
                        setVehicleConfig((prev) => ({
                          ...prev,
                          fuelPricePerLiter: Math.max(
                            1000,
                            parseInt(e.target.value, 10) || 23000,
                          ),
                        }))
                      }
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* BƯỚC 2: CHỌN QUÁN & MÓN ĂN */}
          {step === 2 && (
            <div className="space-y-4">
              <fieldset className="rounded-xl border-2 border-black bg-rose-50 p-4 shadow-[3px_3px_0_#1E293B]">
                <legend className="rounded-lg border border-slate-800 bg-white px-3 py-1 text-sm font-black">Thời gian hẹn</legend>
                <div className="grid grid-cols-2 gap-3 text-xs font-bold sm:grid-cols-3">
                  <label className="col-span-2 sm:col-span-1">Ngày đi
                    <input type="date" value={scheduledDate} onChange={e => setScheduledDate(e.target.value)}
                      className="mt-1 w-full min-w-0 rounded-lg border border-slate-800 bg-white p-2" />
                  </label>
                  <label>Giờ đi
                    <input type="time" value={startTimeSlot} onChange={e => setStartTimeSlot(e.target.value)}
                      className="mt-1 w-full min-w-0 rounded-lg border border-slate-800 bg-white p-2" />
                  </label>
                  <label>Về trước (tùy chọn)
                    <input type="time" value={returnBy} onChange={e => setReturnBy(e.target.value)}
                      className="mt-1 w-full min-w-0 rounded-lg border border-slate-800 bg-white p-2" />
                  </label>
                </div>
                <p className="mt-2 text-xs font-medium leading-relaxed text-slate-700" aria-live="polite">
                  {!timeWindow ? "Chọn giờ đi và giờ về khác nhau." : returnBy
                    ? `Bạn có ${Math.floor(timeWindow.available / 60)} giờ ${timeWindow.available % 60} phút, gồm cả đường về${returnBy < startTimeSlot ? " vào hôm sau" : ""}.`
                    : "Có thể để trống giờ về. Giờ về sớm hơn giờ đi được tính sang hôm sau."}
                  {" "}Gợi ý tính cả thời gian ở quán và không tính thời gian chờ mở cửa.
                </p>
              </fieldset>
              {/* KHỐI TỰ ĐỘNG ĐỀ XUẤT THEO NGÂN SÁCH (SMART BUDGET SUGGESTER) */}
              <div className="p-4 rounded-xl border-2 border-black bg-gradient-to-r from-amber-50 to-rose-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="flex items-center justify-center size-7 rounded-lg bg-yellow-400 text-black border border-black font-black text-sm shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]">
                      💰
                    </span>
                    <h4 className="text-sm font-black text-slate-900">
                      Tự Động Đề Xuất Lộ Trình Theo Ngân Sách
                    </h4>
                  </div>
                  <span className="text-[11px] font-bold text-rose-600 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-300">
                    {vehicleConfig.passengerCount} người
                  </span>
                </div>

                {/* Nhập ngân sách & Quick chips */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                      Ngân sách nhóm
                    </label>
                    <div className="relative flex-1">
                      <input
                        type="number"
                        step={50000}
                        min={50000}
                        max={10000000}
                        value={budget}
                        onChange={(e) =>
                          setBudget(
                            Math.max(0, parseInt(e.target.value, 10) || 0),
                          )
                        }
                        className="w-full px-3 py-1.5 text-xs font-black rounded-lg border-2 border-black bg-white"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        VNĐ
                      </span>
                    </div>
                  </div>

                  {/* Nút chọn nhanh ngân sách */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500">
                      Mốc nhanh:
                    </span>
                    {[200000, 350000, 500000, 800000, 1500000].map((bVal) => (
                      <button
                        key={bVal}
                        type="button"
                        onClick={() => setBudget(bVal)}
                        className={`px-2 py-0.5 text-[11px] font-bold rounded-md border transition cursor-pointer ${
                          budget === bVal
                            ? "bg-[#FF5376] text-white border-black shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]"
                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                        }`}
                      >
                        {bVal >= 1000000
                          ? `${bVal / 1000000} triệu`
                          : `${bVal / 1000}k`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Chọn khu vực ẩm thực mong muốn */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 block">
                      📍 Khu vực ẩm thực hẹn hò:
                    </label>
                    <span className="text-[10px] text-slate-500 font-semibold">
                      Tối ưu bán kính di chuyển
                    </span>
                  </div>
                  <select
                    value={preferredArea}
                    onChange={(e) => setPreferredArea(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white cursor-pointer shadow-[1.5px_1.5px_0px_#1E293B]"
                  >
                    <option value="near_me">📍 Trong 15 km từ điểm đón hoặc xuất phát</option>
                    <option value="thu_duc_di_an">🏙️ TP. Thủ Đức & Dĩ An (Đông Sài Gòn & Bình Dương)</option>
                    <option value="quan_1">✨ Quận 1 & Trung Tâm Sài Gòn</option>
                    <option value="binh_thanh_phu_nhuan">🌳 Bình Thạnh & Phú Nhuận</option>
                    <option value="quan_3_10">🏛️ Quận 3 & Quận 10</option>
                    <option value="quan_7">🌉 Quận 7 & Phú Mỹ Hưng</option>
                    <option value="all">🌐 Tất cả khu vực</option>
                  </select>
                </div>

                {/* Chọn phong cách hẹn hò (Vibe) */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">
                    Phong cách hẹn hò:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setVibe("classic_combo")}
                      className={`p-2 rounded-lg border-2 text-left transition cursor-pointer ${
                        vibe === "classic_combo"
                          ? "border-black bg-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] ring-2 ring-[#FF5376]"
                          : "border-slate-200 bg-white/70 hover:bg-white"
                      }`}
                    >
                      <span className="block font-black text-xs text-slate-900">
                        🍽️ Bữa chính + ☕ Cafe
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        1 quán ăn no + 1 quán cafe chill
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setVibe("street_food")}
                      className={`p-2 rounded-lg border-2 text-left transition cursor-pointer ${
                        vibe === "street_food"
                          ? "border-black bg-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] ring-2 ring-[#FF5376]"
                          : "border-slate-200 bg-white/70 hover:bg-white"
                      }`}
                    >
                      <span className="block font-black text-xs text-slate-900">
                        🍡 Ăn vặt & Trà sữa
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        2 - 3 trạm ăn vặt dạo phố
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setVibe("romantic_luxury")}
                      className={`p-2 rounded-lg border-2 text-left transition cursor-pointer ${
                        vibe === "romantic_luxury"
                          ? "border-black bg-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] ring-2 ring-[#FF5376]"
                          : "border-slate-200 bg-white/70 hover:bg-white"
                      }`}
                    >
                      <span className="block font-black text-xs text-slate-900">
                        🥩 Sang trọng lãng mạn
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        Không gian đẹp, món ăn tinh tế
                      </span>
                    </button>
                  </div>
                </div>

                {favorites.length > 0 && (
                  <label className="flex items-center gap-2 text-xs font-bold">
                    <input type="checkbox" checked={preferSaved} onChange={e => setPreferSaved(e.target.checked)} className="size-4 accent-rose-500" />
                    Ưu tiên quán đã lưu nếu phù hợp ngân sách
                  </label>
                )}
                {/* Nút hành động Đề xuất & Shuffle */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleAutoSuggest(0)}
                    className="flex-1 py-2 px-3 text-xs font-black rounded-lg border-2 border-black bg-[#FF5376] hover:bg-rose-500 text-white transition shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>✨</span>
                    <span>{selectedStops.length ? "Thay danh sách bằng gợi ý" : "Gợi ý lịch trình"}</span>
                  </button>

                  {selectedStops.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleAutoSuggest(1)}
                      className="py-2 px-3 text-xs font-bold rounded-lg border-2 border-black bg-yellow-300 hover:bg-yellow-400 text-slate-950 transition shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>🎲</span>
                      <span>Đổi Gợi Ý Khác</span>
                    </button>
                  )}
                </div>

                {/* Thông báo kết quả đề xuất */}
                {suggestionSummary && selectedStops.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-emerald-100/70 border border-emerald-300 text-[11px] text-emerald-950 font-bold flex items-center gap-2">
                    <span>💡</span>
                    <span>{suggestionSummary}</span>
                  </div>
                )}
              </div>

              {/* Bộ chọn quán ăn thủ công (tùy chỉnh thêm bớt) */}
              <div className="p-4 rounded-xl border-2 border-black bg-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-3">
                <label className="text-sm font-black text-slate-800 flex items-center justify-between">
                  <span>🍽️ Thêm Điểm Dừng Ẩm Thực</span>
                  <span className="text-xs text-slate-500 font-semibold">
                    Đã chọn {selectedStops.length} quán
                  </span>
                </label>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1">
                    <input
                      type="text"
                      placeholder="Tìm tên quán hoặc địa chỉ…"
                      value={searchPlaceText}
                      onChange={(e) => { setSearchPlaceText(e.target.value); setSelectedPlaceIdToAdd("") }}
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black mb-2"
                    />

                    <select
                      value={filteredPlaces.some(p => p.id === selectedPlaceIdToAdd) ? selectedPlaceIdToAdd : filteredPlaces[0]?.id ?? ""}
                      onChange={(e) => setSelectedPlaceIdToAdd(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-slate-50"
                    >
                      {!filteredPlaces.length && <option value="">Không còn quán phù hợp</option>}
                      {filteredPlaces.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.address || "TP. HCM"}{p.hours && " · " + p.hours}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={!filteredPlaces.length}
                    onClick={handleAddStop}
                    className="px-4 py-2 text-xs font-black rounded-lg border-2 border-black bg-yellow-300 hover:bg-yellow-400 transition shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 self-end sm:self-auto h-[42px]"
                  >
                    + Thêm Quán Này
                  </button>
                </div>
              </div>

              {/* Danh sách các quán đã chọn */}
              <div className="space-y-3">
                <h4 className="text-xs font-black text-slate-600 uppercase tracking-wider">
                  Các quán trong chuyến đi
                </h4>
                {selectedStops.length > 0 && (
                  <div className="space-y-2 rounded-xl border-2 border-black bg-[#fff5ef] p-3 text-xs font-bold">
                    <div className="flex flex-wrap justify-between gap-2" aria-live="polite">
                      <span>Tiền ăn cho {vehicleConfig.passengerCount} người</span>
                      <span className={foodTotal > budget ? "text-rose-700" : "text-emerald-800"}>{foodTotal.toLocaleString("vi-VN")}đ</span>
                    </div>
                    <p className="font-medium text-slate-600">Giá mỗi người lấy theo khoảng giá của quán, mặc định 55.000đ nếu thiếu giá. Món đã chọn dùng để ghi chú.</p>
                    {selectedStops.length > 1 && (
                      <label className="flex items-center gap-2">
                        <input type="checkbox" className="size-4 accent-rose-500" checked={autoOrder} onChange={e => setAutoOrder(e.target.checked)} />
                        {autoOrder ? "Ưu tiên giờ mở cửa và đường đi ngắn" : "Giữ thứ tự bên dưới"}
                      </label>
                    )}
                  </div>
                )}

                {selectedStops.length === 0 ? (
                  <div className="p-8 text-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50">
                    <p className="text-sm font-bold text-slate-500">
                      Chưa có quán nào. Hãy thêm ít nhất 1 quán để tiếp tục!
                    </p>
                  </div>
                ) : (
                  selectedStops.map((stop, idx) => {
                    const placeRef = places.find((p) => p.id === stop.placeId)
                    const menuItems = (placeRef?.menu_items || []) as Array<{
                      name?: string
                      dishName?: string
                      price?: number
                    }>

                    return (
                      <div
                        key={stop.placeId}
                        className="p-3.5 rounded-xl border-2 border-black bg-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="size-6 rounded-md bg-black text-white font-black text-xs flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <div>
                              <h5 className="text-sm font-black text-slate-900">
                                {stop.placeName}
                              </h5>
                              <p className="text-[11px] text-slate-500 font-medium">
                                {stop.address}
                              </p>
                              <p className="text-xs text-slate-700">{stop.hours || "Chưa có giờ mở cửa"}</p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveStop(stop.placeId)}
                            className="size-7 rounded-md border border-black bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-xs"
                          >
                            ✕
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs font-bold sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                          <label>Chi phí (đ/người)
                            <input type="number" min={0} step={5000} value={stop.estimatedCostPerPerson}
                              onChange={e => updateStop(idx, { estimatedCostPerPerson: Math.max(0, Number(e.target.value)) })}
                              className="mt-1 w-full rounded-lg border-2 border-black bg-white p-2" />
                          </label>
                          <label>Thời gian (phút)
                            <input type="number" min={1} max={720} step={5} value={stop.estimatedTimeMinutes}
                              onChange={e => updateStop(idx, { estimatedTimeMinutes: Math.min(720, Math.max(1, Math.round(Number(e.target.value)))) })}
                              className="mt-1 w-full rounded-lg border-2 border-black bg-white p-2" />
                          </label>
                          {selectedStops.length > 1 && <div className="col-span-2 flex gap-1 sm:col-span-1">
                            {[-1, 1].map(offset => (
                              <button key={offset} type="button" disabled={!selectedStops[idx + offset]}
                                onClick={() => moveStop(idx, offset)}
                                aria-label={(offset === -1 ? "Đưa lên " : "Đưa xuống ") + stop.placeName}
                                className="rounded-lg border-2 border-black bg-amber-200 px-3 py-2 disabled:opacity-30">
                                {offset === -1 ? "↑ Lên" : "↓ Xuống"}
                              </button>
                            ))}
                          </div>}
                        </div>
                        {/* Chọn món ăn dự định ăn */}
                        <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200 space-y-1.5">
                          <label className="text-[11px] font-black text-amber-900 block">
                            🍜 Món ăn dự kiến thưởng thức tại quán này:
                          </label>

                          {menuItems.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {menuItems.slice(0, 6).map((item, mIdx) => {
                                const dishName =
                                  item.name || item.dishName || `Món ${mIdx + 1}`
                                const isChecked =
                                  stop.selectedDishes.includes(dishName)
                                return (
                                  <button
                                    key={mIdx}
                                    type="button"
                                    onClick={() =>
                                      handleToggleDish(stop.placeId, dishName)
                                    }
                                    className={`px-2 py-1 text-[11px] font-bold rounded-md border transition ${
                                      isChecked
                                        ? "bg-[#FF5376] text-white border-black"
                                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                                    }`}
                                  >
                                    {isChecked ? "✓ " : "+ "}
                                    {dishName}
                                  </button>
                                )
                              })}
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-500 italic">
                              Quán chưa có menu mẫu. Bạn có thể tự thêm món bên
                              dưới.
                            </p>
                          )}

                          {/* Nhập thêm món tự do */}
                          <div className="flex gap-1.5 pt-1">
                            <input
                              type="text"
                              placeholder="Thêm món khác..."
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault()
                                  handleAddCustomDish(
                                    stop.placeId,
                                    (e.target as HTMLInputElement).value,
                                  )
                                  ;(e.target as HTMLInputElement).value = ""
                                }
                              }}
                              className="flex-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 bg-white"
                            />
                            <span className="text-[10px] text-slate-400 self-center">
                              (Enter để thêm)
                            </span>
                          </div>

                          {/* Danh sách món đã chọn */}
                          {stop.selectedDishes.length > 0 && (
                            <p className="text-[11px] text-emerald-800 font-bold">
                              Đã chọn: {stop.selectedDishes.join(" • ")}
                            </p>
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )}

          {/* BƯỚC 3: TỐI ƯU LỘ TRÌNH & DỰ TOÁN CHI PHÍ */}
          {step === 3 && (
            <div className="space-y-4">
              {isCalculating ? (
                <div className="p-12 text-center rounded-2xl border-2 border-black bg-rose-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] space-y-3">
                  <div className="size-12 rounded-full border-4 border-black border-t-[#FF5376] animate-spin mx-auto" />
                  <h4 className="text-base font-black text-slate-900">
                    Đang tính đường đi và thời gian từng chặng…
                  </h4>
                  <p className="text-xs text-slate-600 font-medium">
                    Đang kiểm tra giờ ghé quán và thời gian về.
                  </p>
                </div>
              ) : calculationResult ? (
                <>
                  <div className="rounded-xl border-2 border-black bg-amber-50 p-3 text-xs font-bold">
                    {autoOrder ? "Ưu tiên ghé trong giờ mở cửa, về đúng giờ và rút ngắn đường đi." : "Đã giữ thứ tự bạn chọn."}
                    {calculationResult.estimatedSegments > 0
                      ? " Chưa có dữ liệu đường phố. Quãng đường, giờ đến và tiền xăng được ước tính theo đường chim bay nhân 1,35."
                      : " Thời gian di chuyển dự kiến theo tuyến đường ô tô, chưa tính kẹt xe."}
                  </div>

                  {timingPanel}
                  {/* 4 Khối số liệu Metric Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-xl border-2 border-black bg-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] text-center">
                      <span className="text-[10px] uppercase font-black text-slate-500 block">
                        Tổng quãng đường
                      </span>
                      <span className="text-lg font-black text-[#FF5376]">
                        {calculationResult.totalDistanceKm} km
                      </span>
                    </div>

                    <div className="p-3 rounded-xl border-2 border-black bg-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] text-center">
                      <span className="text-[10px] uppercase font-black text-slate-500 block">
                        Thời gian lái xe
                      </span>
                      <span className="text-lg font-black text-slate-800">
                        ~{calculationResult.totalDurationMinutes} phút
                      </span>
                    </div>

                    <div className="p-3 rounded-xl border-2 border-black bg-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] text-center">
                      <span className="text-[10px] uppercase font-black text-slate-500 block">
                        Thời gian ăn uống
                      </span>
                      <span className="text-lg font-black text-amber-600">
                        ~{calculationResult.totalActivityMinutes} phút
                      </span>
                    </div>

                    <div className="p-3 rounded-xl border-2 border-black bg-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] text-center">
                      <span className="text-[10px] uppercase font-black text-slate-500 block">
                        Tiền xăng ước tính
                      </span>
                      <span className="text-lg font-black text-emerald-600">
                        {calculationResult.estimatedFuelCost.toLocaleString()}đ
                      </span>
                    </div>
                  </div>

                  {/* Bảng so sánh ngân sách & chi tiêu */}
                  <div className="p-3.5 rounded-xl border-2 border-black bg-gradient-to-r from-yellow-50 to-emerald-50 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 text-center sm:text-left">
                      <span className="font-black text-slate-900 block">
                        Cân Đối Ngân Sách Tour:
                      </span>
                      <span className="text-slate-600 font-medium">
                        Ăn uống: ~{calculationResult.estimatedFoodCost.toLocaleString()}đ + Xăng: ~{calculationResult.estimatedFuelCost.toLocaleString()}đ = <b>{calculationResult.totalEstimatedCost.toLocaleString()}đ</b>
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="text-center sm:text-right">
                        <span className="text-[10px] text-slate-500 uppercase font-black block">
                          Ngân sách ban đầu
                        </span>
                        <span className="font-black text-slate-800">
                          {budget.toLocaleString()}đ
                        </span>
                      </div>
                      <div
                        className={`px-2.5 py-1 rounded-lg border-2 border-black font-black text-xs ${
                          calculationResult.totalEstimatedCost <= budget
                            ? "bg-emerald-300 text-emerald-950"
                            : "bg-rose-300 text-rose-950"
                        }`}
                      >
                        {calculationResult.totalEstimatedCost <= budget
                          ? `Dư ${(budget - calculationResult.totalEstimatedCost).toLocaleString()}đ`
                          : `Vượt ${(calculationResult.totalEstimatedCost - budget).toLocaleString()}đ`}
                      </div>
                    </div>
                  </div>

                  {/* Bản đồ trực quan lộ trình Mini-Map */}
                  <div>
                    <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider mb-2">
                      {calculationResult.estimatedSegments ? "Sơ đồ đường đi ước tính" : "Bản đồ lộ trình"}
                    </h4>
                    <DynamicTourRouteMiniMap
                      origin={origin}
                      lover={lover}
                      stops={calculationResult.orderedStops}
                      polyline={calculationResult.fullRoutePolyline}
                    />
                  </div>

                  {/* Danh sách từng chặng chi tiết */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider">
                      Chi tiết hành trình di chuyển ({calculationResult.segments.length} chặng)
                    </h4>
                    <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                      {calculationResult.segments.map((seg, sIdx) => (
                        <div
                          key={sIdx}
                          className="px-3 py-2 rounded-lg border border-black bg-slate-50 text-xs font-medium flex items-center justify-between"
                        >
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="font-bold text-slate-800">
                              Chặng {sIdx + 1}:
                            </span>
                            <span className="truncate">
                              {seg.fromName} → {seg.toName}
                            </span>
                          </div>
                          <span className="font-bold text-[#FF5376] shrink-0 ml-2">
                            {seg.distanceKm} km ({seg.durationMinutes}p)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* BƯỚC 4: HOÀN TẤT & LƯU LỊCH TRÌNH */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border-2 border-black bg-emerald-50 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-3">
                <label className="text-sm font-black text-emerald-950 flex items-center gap-1.5">
                  <span>📅</span> Thông Tin Lịch Trình
                </label>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tên lịch trình
                  </label>
                  <input
                    type="text"
                    value={tourTitle}
                    onChange={(e) => setTourTitle(e.target.value)}
                    placeholder={"Food Tour · " + scheduledDate.split("-").reverse().join("/")}
                    className="w-full px-3.5 py-2.5 text-sm font-bold rounded-lg border-2 border-black bg-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <span>Đi lúc {startTimeSlot} ngày {scheduledDate.split("-").reverse().join("/")}{returnBy && " · Về trước " + returnBy}</span>
                  <button type="button" disabled={isSaving} onClick={() => setStep(2)} className="underline">Đổi thời gian</button>
                </div>
                {timingPanel}
                {schedule && calculationResult && (
                  <div className="mt-3 border-t-2 border-slate-200 pt-3 text-xs font-semibold">
                    <p className="text-slate-600">Tour được lưu thành lịch trình mới. Các lịch hẹn cũ vẫn được giữ nguyên.</p>
                    {!!conflicts.length && (
                      <div role="alert" className="mt-2 rounded-lg border border-amber-700 bg-amber-50 p-2 text-amber-950">
                        <strong>Trùng giờ với {conflicts.length} lịch hẹn</strong>
                        {conflicts.map(item => <p key={item.id}>{item.placeName} · {item.date.split("-").reverse().join("/")} · {item.time}</p>)}
                      </div>
                    )}
                    {calculationResult.totalEstimatedCost > budget && (
                      <p role="alert" className="mt-2 font-bold text-rose-700">Vượt ngân sách {(calculationResult.totalEstimatedCost - budget).toLocaleString("vi-VN")}đ. Bạn có thể quay lại chỉnh chi phí hoặc bỏ bớt điểm.</p>
                    )}
                  </div>
                )}
              </div>

              {/* Tóm tắt nhanh tour */}
              {calculationResult && (
                <div className="p-4 rounded-xl border-2 border-black bg-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-2">
                  <h4 className="text-xs font-black text-slate-900 uppercase">
                    Tóm tắt kế hoạch hẹn hò:
                  </h4>
                  <ul className="text-xs text-slate-700 space-y-1 font-medium list-disc list-inside">
                    <li>
                      <b>{calculationResult.orderedStops.length} quán ẩm thực:</b>{" "}
                      {calculationResult.orderedStops
                        .map((s) => s.placeName)
                        .join(" → ")}
                    </li>
                    <li>
                      <b>Tổng quãng đường khép kín:</b>{" "}
                      {calculationResult.totalDistanceKm} km
                    </li>
                    <li>
                      {calculationResult.totalDurationMinutes + calculationResult.totalActivityMinutes} phút
                      {" "}({calculationResult.totalDurationMinutes} phút di chuyển, {calculationResult.totalActivityMinutes} phút tại quán)
                    </li>
                    <li>
                      <b>{calculationResult.totalEstimatedCost.toLocaleString("vi-VN")}đ</b> cho cả nhóm, khoảng{" "}
                      {Math.ceil(calculationResult.totalEstimatedCost / vehicleConfig.passengerCount).toLocaleString("vi-VN")}đ/người
                      {calculationResult.estimatedSegments > 0 && " (ước tính khi chưa có dữ liệu đường phố)"}
                    </li>
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="px-5 py-4 border-t-2 border-black bg-slate-50 flex items-center justify-between">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((prev) => (prev - 1) as any)}
              disabled={isSaving || isCalculating}
              className="px-4 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white hover:bg-slate-100 text-slate-800 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5"
            >
              ← Quay Lại
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            {step === 1 && (
              <button
                type="button"
                disabled={isLocatingOrigin || isLocatingPartnerGPS}
                onClick={() => setStep(2)}
                className="px-5 py-2.5 text-xs font-black rounded-lg border-2 border-black bg-[#FF5376] hover:bg-rose-500 text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5"
              >
                Tiếp Tục: Chọn Quán & Món →
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                disabled={!selectedStops.length}
                onClick={handleProceedToStep3}
                className="px-5 py-2.5 text-xs font-black rounded-lg border-2 border-black bg-[#FF5376] hover:bg-rose-500 text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5"
              >
                Xem lộ trình →
              </button>
            )}

            {step === 3 && (
              <button
                type="button"
                onClick={() => setStep(4)}
                disabled={isCalculating || !calculationResult}
                className="px-5 py-2.5 text-xs font-black rounded-lg border-2 border-black bg-[#FF5376] hover:bg-rose-500 text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50"
              >
                Tiếp Tục: Xác Nhận & Lưu →
              </button>
            )}

            {step === 4 && (
              <button
                type="button"
                onClick={handleSaveTour}
                disabled={isSaving || !schedule}
                className="px-6 py-2.5 text-xs font-black rounded-lg border-2 border-black bg-emerald-400 hover:bg-emerald-500 text-slate-950 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50 flex items-center gap-2"
              >
                {isSaving ? "Đang lưu lịch trình..." : "Lưu lịch trình"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

"use client"

import { useState, useEffect } from "react"
import dynamic from "next/dynamic"
import { useAuth } from "@/contexts/AuthContext"
import { useCouple } from "@/hooks/useCouple"
import {
  requestCurrentPosition,
  reverseGeocodeOsm,
} from "@/utils/geolocation"
import { createItinerary } from "@/services/itineraryClientService"
import { createBatchSchedulesInDb } from "@/services/scheduleClientService"
import { planFullTour } from "@/services/tourRoutingService"
import { suggestTourByBudget } from "@/services/tourBudgetSuggester"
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
  onSuccess: (itineraryId: string) => void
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
  userHomeCoordinate?: { lat: number; lng: number; addressName?: string }
}

export default function SmartDateTourModal({
  isOpen,
  onClose,
  onSuccess,
  places,
  userHomeCoordinate,
}: SmartDateTourModalProps) {
  const { user, profile, openAuthModal } = useAuth()
  const { couple } = useCouple()

  // Trạng thái từng bước Wizard (1 -> 2 -> 3 -> 4)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)

  // Bước 1: Điểm xuất phát & Người thương & Phương tiện
  const [origin, setOrigin] = useState<TourOrigin>(() => ({
    type: "saved_home",
    coordinate: userHomeCoordinate || { lat: 10.7769, lng: 106.7009 },
    addressName: userHomeCoordinate?.addressName || "Quận 1, TP. Hồ Chí Minh",
  }))
  const [isLocatingOrigin, setIsLocatingOrigin] = useState(false)

  const [lover, setLover] = useState<LoverInfo>(() => ({
    isWithLover: true,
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
  const [shuffleSeed, setShuffleSeed] = useState<number>(0)
  const [suggestionSummary, setSuggestionSummary] = useState<string>("")

  // Bước 3: Tính toán & Tối ưu lộ trình
  const [isCalculating, setIsCalculating] = useState(false)
  const [calculationResult, setCalculationResult] =
    useState<TourCalculationResult | null>(null)

  // Bước 4: Lưu lịch trình
  const [tourTitle, setTourTitle] = useState("")
  const [scheduledDate, setScheduledDate] = useState(() => {
    const today = new Date()
    return today.toISOString().split("T")[0]
  })
  const [startTimeSlot, setStartTimeSlot] = useState("18:00")
  const [isSaving, setIsSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")

  // Khởi tạo thông tin người thương nếu có
  useEffect(() => {
    if (couple?.partner) {
      setLover((prev) => ({
        ...prev,
        partnerName: couple.partner?.display_name || "Người thương",
        partnerAvatar: couple.partner?.avatar_url || "",
      }))
    }
  }, [couple])

  // Cập nhật vị trí xuất phát mặc định nếu có props
  useEffect(() => {
    if (userHomeCoordinate) {
      setOrigin({
        type: "saved_home",
        coordinate: userHomeCoordinate,
        addressName:
          userHomeCoordinate.addressName || "Điểm xuất phát của bạn",
      })
    }
  }, [userHomeCoordinate])

  // Reset form khi mở modal
  useEffect(() => {
    if (isOpen) {
      setStep(1)
      setErrorMsg("")
      if (places.length > 0 && selectedStops.length === 0) {
        setSelectedPlaceIdToAdd(places[0].id)
      }
      const todayStr = new Date().toLocaleDateString("vi-VN")
      setTourTitle(`Food Tour Hẹn Hò - ${todayStr}`)
    }
  }, [isOpen, places, selectedStops.length])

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

  // 2. Thêm quán ăn vào tour
  const handleAddStop = () => {
    const place = places.find((p) => p.id === selectedPlaceIdToAdd)
    if (!place) return

    if (selectedStops.some((s) => s.placeId === place.id)) {
      setErrorMsg("Quán ăn này đã có trong lộ trình của bạn!")
      return
    }

    let defaultDishes: string[] = []
    if (place.menu_items && Array.isArray(place.menu_items)) {
      defaultDishes = place.menu_items
        .slice(0, 2)
        .map((m: any) => m.name || m.dishName || "")
        .filter(Boolean)
    }

    const newStop: TourStop = {
      placeId: place.id,
      placeName: place.name,
      address: place.address || "TP. Hồ Chí Minh",
      coordinate: {
        lat: place.latitude || 10.7769,
        lng: place.longitude || 106.7009,
      },
      category: place.badge || "Ẩm thực",
      imageUrl: place.image,
      selectedDishes: defaultDishes,
      estimatedTimeMinutes: 60,
    }

    setSelectedStops((prev) => [...prev, newStop])
    setErrorMsg("")
  }

  // 3. Xóa quán ăn khỏi tour
  const handleRemoveStop = (placeId: string) => {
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
    const nextSeed = shuffleSeed + offset
    setShuffleSeed(nextSeed)

    const userAnchorCoord = lover.isWithLover
      ? lover.pickupCoordinate
      : origin.coordinate

    const result = suggestTourByBudget({
      places,
      budget,
      vibe,
      userCoord: userAnchorCoord,
      passengerCount: vehicleConfig.passengerCount || 2,
      seed: nextSeed,
    })

    if (result.stops.length > 0) {
      setSelectedStops(result.stops)
      setSuggestionSummary(result.summaryText)
      setErrorMsg("")
    } else {
      setErrorMsg(
        "Không tìm thấy tổ hợp quán phù hợp với mức ngân sách này. Bạn hãy thử tăng ngân sách hoặc đổi phong cách nhé!",
      )
    }
  }

  // 6. Xử lý chuyển sang Bước 3 và tính toán tối ưu
  const handleProceedToStep3 = async () => {
    if (selectedStops.length === 0) {
      setErrorMsg("Vui lòng chọn ít nhất 1 quán ăn cho tour hẹn hò!")
      return
    }

    setErrorMsg("")
    setIsCalculating(true)
    setStep(3)

    try {
      const result = await planFullTour(
        origin,
        lover,
        selectedStops,
        vehicleConfig,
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

    if (!calculationResult || calculationResult.orderedStops.length === 0) {
      setErrorMsg("Chưa có kết quả lộ trình để lưu.")
      return
    }

    setIsSaving(true)
    setErrorMsg("")

    try {
      // 1. Tạo Itinerary mới
      const itinRes = await createItinerary({
        userId: user.id,
        title: tourTitle.trim() || `Food Tour Hẹn Hò - ${scheduledDate}`,
        description: `Tour ${calculationResult.orderedStops.length} điểm ẩm thực. ${
          lover.isWithLover
            ? `Đi cùng ${lover.partnerName || "người thương"}.`
            : ""
        } Tổng quãng đường: ${calculationResult.totalDistanceKm}km, tiền xăng dự kiến: ${calculationResult.estimatedFuelCost.toLocaleString()}đ.`,
        startDate: scheduledDate,
        endDate: scheduledDate,
        isDefault: false,
      })

      if (!itinRes.success || !itinRes.data) {
        throw new Error(itinRes.error || "Không thể tạo lịch trình mới.")
      }

      const newItineraryId = itinRes.data.id

      // 2. Tính toán khung giờ cho từng quán
      // Giả sử bắt đầu lúc startTimeSlot (mặc định 18:00)
      const [startHourStr, startMinStr] = startTimeSlot.split(":")
      let currentMinutes =
        parseInt(startHourStr || "18", 10) * 60 +
        parseInt(startMinStr || "0", 10)

      const schedulePayloads = calculationResult.orderedStops.map(
        (stop, idx) => {
          const fromHour = Math.floor(currentMinutes / 60)
            .toString()
            .padStart(2, "0")
          const fromMin = (currentMinutes % 60).toString().padStart(2, "0")

          const duration = stop.estimatedTimeMinutes || 60
          currentMinutes += duration

          const toHour = Math.floor(currentMinutes / 60)
            .toString()
            .padStart(2, "0")
          const toMin = (currentMinutes % 60).toString().padStart(2, "0")

          // Cộng thêm thời gian di chuyển tới điểm tiếp theo (ước tính ~15 phút)
          currentMinutes += 15

          const dishesNote =
            stop.selectedDishes.length > 0
              ? `Món dự định ăn: ${stop.selectedDishes.join(", ")}.`
              : ""

          return {
            userId: user.id,
            placeId: stop.placeId,
            itineraryId: newItineraryId,
            scheduledDate: scheduledDate,
            timeSlot: `${fromHour}:${fromMin} - ${toHour}:${toMin}`,
            partySize: vehicleConfig.passengerCount || 2,
            notes: `Trạm ${idx + 1}: ${stop.placeName}. ${dishesNote} ${
              stop.customNotes ? `Ghi chú: ${stop.customNotes}` : ""
            }`.trim(),
            status: "confirmed" as const,
          }
        },
      )

      // 3. Batch insert vào Supabase schedules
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

  const filteredPlaces = places.filter(
    (p) =>
      p.name.toLowerCase().includes(searchPlaceText.toLowerCase()) ||
      (p.address &&
        p.address.toLowerCase().includes(searchPlaceText.toLowerCase())),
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
                Tối ưu quãng đường ngắn nhất, đưa đón người thương và tính tiền xăng
              </p>
            </div>
          </div>

          <button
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
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl border-2 border-red-500 bg-red-50 text-red-800 text-xs font-bold flex items-center gap-2">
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
                  onChange={(e) =>
                    setOrigin((prev) => ({
                      ...prev,
                      type: "custom_address",
                      addressName: e.target.value,
                    }))
                  }
                  placeholder="Nhập địa chỉ hoặc vị trí xuất phát..."
                  className="w-full px-3.5 py-2.5 text-sm font-semibold rounded-lg border-2 border-black bg-white focus:outline-hidden focus:ring-2 focus:ring-[#FF5376]"
                />
              </div>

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
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Địa chỉ đón (Nhà người thương)
                        </label>
                        <input
                          type="text"
                          value={lover.pickupAddress}
                          onChange={(e) =>
                            setLover((prev) => ({
                              ...prev,
                              pickupAddress: e.target.value,
                              dropoffAddress: e.target.value,
                            }))
                          }
                          placeholder="Địa chỉ nhà người thương..."
                          className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                        />
                      </div>
                    </div>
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
                    Smart Budget Match
                  </span>
                </div>

                {/* Nhập ngân sách & Quick chips */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                      Tổng ngân sách:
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

                {/* Nút hành động Đề xuất & Shuffle */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleAutoSuggest(0)}
                    className="flex-1 py-2 px-3 text-xs font-black rounded-lg border-2 border-black bg-[#FF5376] hover:bg-rose-500 text-white transition shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>✨</span>
                    <span>Tự Động Gợi Ý Lịch Trình Ngay</span>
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
                      placeholder="Tìm tên quán..."
                      value={searchPlaceText}
                      onChange={(e) => setSearchPlaceText(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black mb-2"
                    />

                    <select
                      value={selectedPlaceIdToAdd}
                      onChange={(e) => setSelectedPlaceIdToAdd(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-slate-50"
                    >
                      {filteredPlaces.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.address || "TP. HCM"}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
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
                  Các quán trong chuyến đi (Thuật toán sẽ tự động tối ưu thứ tự
                  ngắn nhất ở bước sau)
                </h4>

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
                    Đang tính toán quãng đường ngắn nhất qua OSRM...
                  </h4>
                  <p className="text-xs text-slate-600 font-medium">
                    Hệ thống đang chạy thuật toán TSP để sắp xếp các quán theo lộ
                    trình tối ưu nhất
                  </p>
                </div>
              ) : calculationResult ? (
                <>
                  {/* Băng thông báo tối ưu */}
                  <div className="p-3 rounded-xl border-2 border-black bg-emerald-300 text-emerald-950 font-black text-xs sm:text-sm flex items-center gap-2 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
                    <span>🎉</span>
                    <span>
                      Đã tối ưu thứ tự ghé thăm giúp tiết kiệm tối đa thời gian
                      và quãng đường di chuyển!
                    </span>
                  </div>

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
                      Bản đồ tuyến đường thực tế (OSRM OpenStreetMap)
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
                    placeholder="Tên tour hẹn hò..."
                    className="w-full px-3.5 py-2.5 text-sm font-bold rounded-lg border-2 border-black bg-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Ngày khởi hành
                    </label>
                    <input
                      type="date"
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Giờ bắt đầu
                    </label>
                    <input
                      type="time"
                      value={startTimeSlot}
                      onChange={(e) => setStartTimeSlot(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg border-2 border-black bg-white"
                    />
                  </div>
                </div>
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
                      <b>Tổng thời gian dự kiến:</b> ~
                      {Math.round(
                        (calculationResult.totalDurationMinutes +
                          calculationResult.totalActivityMinutes) /
                          60,
                      )}{" "}
                      tiếng (lái xe ~{calculationResult.totalDurationMinutes}p +
                      ăn uống ~{calculationResult.totalActivityMinutes}p)
                    </li>
                    <li>
                      <b>Ước tính tiền xăng:</b> ~
                      {calculationResult.estimatedFuelCost.toLocaleString()} VNĐ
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
                onClick={() => setStep(2)}
                className="px-5 py-2.5 text-xs font-black rounded-lg border-2 border-black bg-[#FF5376] hover:bg-rose-500 text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5"
              >
                Tiếp Tục: Chọn Quán & Món →
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                onClick={handleProceedToStep3}
                className="px-5 py-2.5 text-xs font-black rounded-lg border-2 border-black bg-[#FF5376] hover:bg-rose-500 text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5"
              >
                Tiếp Tục: Tối Ưu Lộ Trình →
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
                disabled={isSaving}
                className="px-6 py-2.5 text-xs font-black rounded-lg border-2 border-black bg-emerald-400 hover:bg-emerald-500 text-slate-950 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50 flex items-center gap-2"
              >
                {isSaving ? "Đang lưu lịch trình..." : "💾 Lưu & Kích Hoạt Tour"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

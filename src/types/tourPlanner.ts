export type VehicleType = "motorbike" | "car"

export type DateTourVibe = "classic_combo" | "street_food" | "romantic_luxury"

export interface TourOrigin {
  type: "current_gps" | "saved_home" | "custom_address"
  coordinate: { lat: number; lng: number }
  addressName: string
}

export interface LoverInfo {
  isWithLover: boolean
  partnerName?: string
  partnerAvatar?: string
  pickupCoordinate: { lat: number; lng: number }
  pickupAddress: string
  dropoffCoordinate: { lat: number; lng: number }
  dropoffAddress: string
}

export interface TourStop {
  placeId: string
  placeName: string
  address: string
  coordinate: { lat: number; lng: number }
  category: string
  imageUrl?: string
  hours?: string | null
  priceRange?: string
  estimatedCostPerPerson?: number
  selectedDishes: string[]
  customNotes?: string
  estimatedTimeMinutes: number
}

export interface TourVehicleConfig {
  vehicleType: VehicleType
  vehicleCount: number
  passengerCount: number
  fuelConsumptionPer100km: number // 2.2L cho xe máy, 8.0L cho ô tô
  fuelPricePerLiter: number       // 23,000 VNĐ/L
}

export interface TourBudgetConfig {
  totalBudget: number             // Ví dụ: 500,000 VNĐ
  vibe: DateTourVibe
}

export interface TourRouteSegment {
  fromName: string
  toName: string
  distanceKm: number
  durationMinutes: number
  geometry: Array<[number, number]> // Tọa độ Leaflet [lat, lng]
}

export interface TourCalculationResult {
  /** Số phút từ lúc xuất phát đến từng quán, gồm cả thời gian ở các quán trước. */
  arrivalMinutes: number[]
  estimatedSegments: number
  orderedStops: TourStop[]
  segments: TourRouteSegment[]
  totalDistanceKm: number
  totalDurationMinutes: number
  totalActivityMinutes: number
  estimatedFoodCost: number
  estimatedFuelCost: number
  totalEstimatedCost: number
  fullRoutePolyline: Array<[number, number]>
}

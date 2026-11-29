export type VehicleType = "motorbike" | "car"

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

export interface TourRouteSegment {
  fromName: string
  toName: string
  distanceKm: number
  durationMinutes: number
  geometry: Array<[number, number]> // Tọa độ Leaflet [lat, lng]
}

export interface TourCalculationResult {
  orderedStops: TourStop[]
  segments: TourRouteSegment[]
  totalDistanceKm: number
  totalDurationMinutes: number
  totalActivityMinutes: number
  estimatedFuelCost: number
  fullRoutePolyline: Array<[number, number]>
}

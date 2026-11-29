import type {
  TourOrigin,
  LoverInfo,
  TourStop,
  TourVehicleConfig,
  TourRouteSegment,
  TourCalculationResult,
} from "@/types/tourPlanner"

/**
 * Tính khoảng cách đường chim bay giữa 2 tọa độ (Haversine Formula) theo km
 */
export function calculateHaversineDistance(
  c1: { lat: number; lng: number },
  c2: { lat: number; lng: number },
): number {
  const R = 6371 // Bán kính trái đất (km)
  const dLat = ((c2.lat - c1.lat) * Math.PI) / 180
  const dLon = ((c2.lng - c1.lng) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((c1.lat * Math.PI) / 180) *
      Math.cos((c2.lat * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 100) / 100
}

/**
 * Tính chi phí xăng ước tính theo tổng số km và cấu hình phương tiện
 */
export function calculateFuelCost(
  distanceKm: number,
  config: TourVehicleConfig,
): number {
  if (distanceKm <= 0 || config.vehicleCount <= 0) return 0
  const totalLiters =
    (distanceKm / 100) *
    config.fuelConsumptionPer100km *
    config.vehicleCount
  return Math.round(totalLiters * config.fuelPricePerLiter)
}

/**
 * Sinh danh sách hoán vị các phần tử trong mảng (dành cho TSP)
 */
function permute<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr]
  const result: T[][] = []
  for (let i = 0; i < arr.length; i++) {
    const current = arr[i]
    const remaining = arr.slice(0, i).concat(arr.slice(i + 1))
    const remainingPerms = permute(remaining)
    for (const p of remainingPerms) {
      result.push([current, ...p])
    }
  }
  return result
}

/**
 * Tối ưu hóa thứ tự các điểm dừng ẩm thực sao cho tổng quãng đường ngắn nhất (TSP)
 */
export function optimizeTourStops(
  startCoord: { lat: number; lng: number },
  endCoord: { lat: number; lng: number },
  stops: TourStop[],
): TourStop[] {
  if (stops.length <= 1) return [...stops]

  // Đối với số lượng quán <= 6, chạy thuật toán vét cạn hoán vị tức thì (< 3ms)
  const permutations = permute(stops)
  let bestPerm = stops
  let minTotalDistance = Infinity

  for (const perm of permutations) {
    let currentDistance = 0
    let prev = startCoord

    for (const stop of perm) {
      currentDistance += calculateHaversineDistance(prev, stop.coordinate)
      prev = stop.coordinate
    }
    currentDistance += calculateHaversineDistance(prev, endCoord)

    if (currentDistance < minTotalDistance) {
      minTotalDistance = currentDistance
      bestPerm = perm
    }
  }

  return bestPerm
}

/**
 * Gọi API OSRM công khai để định tuyến đường phố giữa 2 tọa độ
 */
async function fetchOsrmRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): Promise<{
  distanceKm: number
  durationMinutes: number
  geometry: Array<[number, number]>
} | null> {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 3500)

    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`
    const res = await fetch(url, { signal: controller.signal })
    clearTimeout(timeoutId)

    if (!res.ok) return null

    const data = await res.json()
    if (!data.routes || !data.routes[0]) return null

    const route = data.routes[0]
    const distanceKm = Math.round((route.distance / 1000) * 10) / 10
    const durationMinutes = Math.round(route.duration / 60)

    // OSRM trả về tọa độ [lng, lat], Leaflet yêu cầu [lat, lng]
    const geometry: Array<[number, number]> = (
      route.geometry.coordinates as Array<[number, number]>
    ).map(([lng, lat]) => [lat, lng])

    return {
      distanceKm,
      durationMinutes,
      geometry,
    }
  } catch {
    return null
  }
}

/**
 * Tạo chặng dự phòng khi OSRM offline/lỗi mạng bằng công thức Haversine
 */
function createFallbackSegment(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  fromName: string,
  toName: string,
): TourRouteSegment {
  const directDistance = calculateHaversineDistance(from, to)
  // Hệ số 1.35x tính uốn khúc đường đô thị
  const distanceKm = Math.round(directDistance * 1.35 * 10) / 10
  // Giả định tốc độ trung bình 28 km/h trong đô thị
  const durationMinutes = Math.max(
    3,
    Math.round((distanceKm / 28) * 60),
  )

  return {
    fromName,
    toName,
    distanceKm,
    durationMinutes,
    geometry: [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ],
  }
}

/**
 * Lập toàn bộ kế hoạch tour: Sắp xếp thứ tự quán ngắn nhất, lấy định tuyến từng chặng và tính toán tổng số liệu
 */
export async function planFullTour(
  origin: TourOrigin,
  lover: LoverInfo,
  stops: TourStop[],
  vehicleConfig: TourVehicleConfig,
): Promise<TourCalculationResult> {
  const myStartCoord = origin.coordinate
  const myStartName = origin.addressName || "Điểm xuất phát (Nhà bạn)"

  // Xác định điểm neo bắt đầu và kết thúc tour ẩm thực
  let tourStartCoord = myStartCoord
  let tourEndCoord = myStartCoord

  if (lover.isWithLover) {
    tourStartCoord = lover.pickupCoordinate
    tourEndCoord = lover.dropoffCoordinate || lover.pickupCoordinate
  }

  // 1. Tối ưu hóa thứ tự các quán ăn
  const orderedStops = optimizeTourStops(tourStartCoord, tourEndCoord, stops)

  // 2. Tạo danh sách các trạm dừng tuần tự theo đúng logic
  // Chặng 1: Xuất phát -> Đón người thương (nếu có)
  // Chặng 2..N: Các quán ăn tối ưu
  // Chặng N+1: Chở người thương về nhà (nếu có)
  // Chặng N+2: Quay về điểm xuất phát
  interface Station {
    name: string
    coord: { lat: number; lng: number }
  }

  const stations: Station[] = []
  stations.push({ name: myStartName, coord: myStartCoord })

  if (lover.isWithLover) {
    stations.push({
      name: `Đón ${lover.partnerName || "người thương"} (${lover.pickupAddress})`,
      coord: lover.pickupCoordinate,
    })
  }

  for (const stop of orderedStops) {
    stations.push({
      name: stop.placeName,
      coord: stop.coordinate,
    })
  }

  if (lover.isWithLover) {
    stations.push({
      name: `Đưa ${lover.partnerName || "người thương"} về (${lover.dropoffAddress})`,
      coord: lover.dropoffCoordinate,
    })
  }

  stations.push({
    name: `Về lại nơi xuất phát (${myStartName})`,
    coord: myStartCoord,
  })

  // 3. Định tuyến từng chặng
  const segments: TourRouteSegment[] = []
  const fullRoutePolyline: Array<[number, number]> = []

  let totalDistanceKm = 0
  let totalDurationMinutes = 0

  for (let i = 0; i < stations.length - 1; i++) {
    const fromStation = stations[i]
    const toStation = stations[i + 1]

    // Nếu 2 trạm trùng nhau (ví dụ: đã đón từ đầu hoặc cùng vị trí), bỏ qua chặng 0km
    if (
      fromStation.coord.lat === toStation.coord.lat &&
      fromStation.coord.lng === toStation.coord.lng
    ) {
      continue
    }

    const osrmResult = await fetchOsrmRoute(
      fromStation.coord,
      toStation.coord,
    )

    if (osrmResult) {
      segments.push({
        fromName: fromStation.name,
        toName: toStation.name,
        distanceKm: osrmResult.distanceKm,
        durationMinutes: osrmResult.durationMinutes,
        geometry: osrmResult.geometry,
      })
      totalDistanceKm += osrmResult.distanceKm
      totalDurationMinutes += osrmResult.durationMinutes
      fullRoutePolyline.push(...osrmResult.geometry)
    } else {
      const fallback = createFallbackSegment(
        fromStation.coord,
        toStation.coord,
        fromStation.name,
        toStation.name,
      )
      segments.push(fallback)
      totalDistanceKm += fallback.distanceKm
      totalDurationMinutes += fallback.durationMinutes
      fullRoutePolyline.push(...fallback.geometry)
    }
  }

  totalDistanceKm = Math.round(totalDistanceKm * 10) / 10

  // 4. Tính toán tổng thời gian trải nghiệm (ăn uống, thưởng thức tại các quán)
  const totalActivityMinutes = orderedStops.reduce(
    (sum, s) => sum + (s.estimatedTimeMinutes || 60),
    0,
  )

  // 5. Tính toán tiền xăng và chi phí ăn uống ước tính
  const estimatedFuelCost = calculateFuelCost(totalDistanceKm, vehicleConfig)
  const estimatedFoodCost = orderedStops.reduce((sum, s) => {
    const costPerPerson = s.estimatedCostPerPerson || 65000
    return sum + costPerPerson * (vehicleConfig.passengerCount || 2)
  }, 0)
  const totalEstimatedCost = estimatedFuelCost + estimatedFoodCost

  return {
    orderedStops,
    segments,
    totalDistanceKm,
    totalDurationMinutes,
    totalActivityMinutes,
    estimatedFoodCost,
    estimatedFuelCost,
    totalEstimatedCost,
    fullRoutePolyline,
  }
}

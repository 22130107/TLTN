import type {
  TourOrigin,
  LoverInfo,
  TourStop,
  TourVehicleConfig,
  TourRouteSegment,
  TourCalculationResult,
} from "@/types/tourPlanner"
import { parseHours, visitFits, type TourWindow } from "@/services/tourHours"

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

type Point = TourOrigin["coordinate"]

// Same urban detour and average speed as the offline route estimate.
export function estimateMinutes(km: number) {
  return km === 0 ? 0 : Math.max(3, Math.round(Math.round(km * 13.5) / 10 / 28 * 60))
}

export function optimizeTourStops(
  start: Point, end: Point, stops: TourStop[], window?: TourWindow,
  pickupMinutes = 0, returnMinutes = 0,
): TourStop[] {
  const n = stops.length
  if (n < 2) return [...stops]
  const coords = [start, ...stops.map(stop => stop.coordinate), end]
  const distances = coords.map(a => coords.map(b => calculateHaversineDistance(a, b)))
  const order = stops.map((_, i) => i + 1)
  let best = [...order]
  const hours = stops.map(stop => parseHours(stop.hours))
  const timed = window && (Number.isFinite(window.available) || hours.some(Boolean))
  // Compare orders by infeasible visits, late return, then distance.
  function evaluate(path: number[]) {
    let elapsed = pickupMinutes, closed = 0, km = 0, prev = 0
    for (const id of path) {
      const distance = distances[prev][id]
      km += distance
      if (timed) {
        elapsed += estimateMinutes(distance)
        const stay = stops[id - 1].estimatedTimeMinutes
        if (!visitFits(hours[id - 1], window.start + elapsed, stay)) closed++
        elapsed += stay
      }
      prev = id
    }
    const last = distances[prev][n + 1]
    const late = timed ? Math.max(0, elapsed + estimateMinutes(last) + returnMinutes - window.available) : 0
    return { closed, late, km: km + last }
  }

  let score = evaluate(best)
  function improve(path: number[]) {
    const next = evaluate(path)
    if (next.closed !== score.closed ? next.closed < score.closed :
        next.late !== score.late ? next.late < score.late : next.km < score.km - 1e-8) {
      best = [...path]
      score = next
      return true
    }
    return false
  }
  if (n <= 7) {
    const visit = (i: number, last: number, distance: number) => {
      if (!score.closed && !score.late && distance >= score.km) return
      if (i === n) {
        improve(order)
        return
      }
      for (let j = i; j < n; j++) {
        const next = order[j]
        order[j] = order[i]
        order[i] = next
        visit(i + 1, next, distance + distances[last][next])
        order[i] = order[j]
        order[j] = next
      }
    }
    visit(0, 0, 0)
  } else if (timed) {
    // Reversing a segment changes arrival times at all subsequent stops.
    for (let pass = 0; pass < 12; pass++) {
      let changed = false
      const current = best
      for (let i = 0; i < n - 1; i++) {
        for (let j = i + 1; j < n; j++) {
          const trial = [...current.slice(0, i), ...current.slice(i, j + 1).reverse(), ...current.slice(j + 1)]
          if (improve(trial)) changed = true
        }
      }
      if (!changed) break
    }
  } else {
    // 2-opt giữ nguyên hai điểm đầu/cuối, chỉ đảo đoạn nếu rút ngắn đường đi.
    for (let pass = 0; pass < 25; pass++) {
      let gain = 0.001
      let left = -1, right = -1
      for (let i = 0; i < n - 1; i++) {
        const a = best[i - 1] ?? 0, b = best[i]
        for (let j = i + 1; j < n; j++) {
          const c = best[j], d = best[j + 1] ?? n + 1
          const saving = distances[a][b] + distances[c][d] - distances[a][c] - distances[b][d]
          if (saving > gain) {
            gain = saving
            left = i
            right = j
          }
        }
      }
      if (left < 0) break
      best.splice(left, right - left + 1, ...best.slice(left, right + 1).reverse())
    }
  }
  return best.map(id => stops[id - 1])
}

interface Station {
  name: string
  coord: Point
  stop?: TourStop
}

function samePoint(a: Point, b: Point) {
  return a.lat === b.lat && a.lng === b.lng
}

type Leg = { distance: number; duration: number; steps: {geometry: {coordinates: [number, number][]}}[] }

// Một lần gọi cho cả hành trình để thời gian chờ không tăng theo số điểm.
async function fetchRoute(coords: Point[]): Promise<Leg[] | null> {
  if (coords.length < 2) return []
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5500)
  try {
    const path = coords.map(p => `${p.lng},${p.lat}`).join(";")
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${path}?overview=false&geometries=geojson&steps=true`,
      { signal: controller.signal },
    )
    if (!res.ok) return null
    const legs: Leg[] = (await res.json()).routes?.[0]?.legs
    if (legs?.length !== coords.length - 1 || !legs.every(leg =>
      Number.isFinite(leg.distance) && leg.distance >= 0 &&
      Number.isFinite(leg.duration) && leg.duration >= 0 &&
      leg.steps.length && leg.steps.every(step => step.geometry.coordinates.length &&
        step.geometry.coordinates.every(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat)))
    )) return null
    return legs
  } catch {
    return null
  } finally {
    clearTimeout(timer)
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
  const durationMinutes = estimateMinutes(directDistance)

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
  autoOrder = true,
  window?: TourWindow,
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
  const orderedStops = autoOrder ? optimizeTourStops(
    tourStartCoord, tourEndCoord, stops, window,
    estimateMinutes(calculateHaversineDistance(myStartCoord, tourStartCoord)),
    estimateMinutes(calculateHaversineDistance(tourEndCoord, myStartCoord)),
  ) : [...stops]

  // 2. Tạo danh sách các trạm dừng tuần tự theo đúng logic
  // Chặng 1: Xuất phát -> Đón người thương (nếu có)
  // Chặng 2..N: Các quán ăn tối ưu
  // Chặng N+1: Chở người thương về nhà (nếu có)
  // Chặng N+2: Quay về điểm xuất phát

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
      stop,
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

  const coords = stations.map(s => s.coord).filter((coord, i) =>
    !i || !samePoint(coord, stations[i - 1].coord))
  const legs = await fetchRoute(coords)
  const segments: TourRouteSegment[] = []
  const arrivalMinutes: number[] = []
  let totalDurationMinutes = 0
  let totalActivityMinutes = 0

  for (let i = 1; i < stations.length; i++) {
    const from = stations[i - 1], to = stations[i]
    if (!samePoint(from.coord, to.coord)) {
      const leg = legs?.[segments.length]
      const segment: TourRouteSegment = leg ? {
        fromName: from.name,
        toName: to.name,
        distanceKm: Math.round(leg.distance / 100) / 10,
        durationMinutes: Math.ceil(leg.duration / 60),
        geometry: leg.steps.flatMap(step => step.geometry.coordinates.map(
          ([lng, lat]): [number, number] => [lat, lng],
        )),
      } : createFallbackSegment(from.coord, to.coord, from.name, to.name)
      segments.push(segment)
      totalDurationMinutes += segment.durationMinutes
    }
    // Hai quán cùng tọa độ vẫn cần hai khung giờ riêng.
    if (to.stop) {
      arrivalMinutes.push(totalDurationMinutes + totalActivityMinutes)
      totalActivityMinutes += to.stop.estimatedTimeMinutes
    }
  }
  const totalDistanceKm = Math.round(segments.reduce((sum, seg) => sum + seg.distanceKm, 0) * 10) / 10
  const fullRoutePolyline = segments.flatMap(seg => seg.geometry)

  // 5. Tính toán tiền xăng và chi phí ăn uống ước tính
  const estimatedFuelCost = calculateFuelCost(totalDistanceKm, vehicleConfig)
  const estimatedFoodCost = orderedStops.reduce((sum, s) => {
    const costPerPerson = s.estimatedCostPerPerson ?? 55000
    return sum + costPerPerson * (vehicleConfig.passengerCount || 2)
  }, 0)
  const totalEstimatedCost = estimatedFuelCost + estimatedFoodCost

  return {
    arrivalMinutes,
    estimatedSegments: legs ? 0 : segments.length,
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

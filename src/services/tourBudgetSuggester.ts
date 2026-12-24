import { calculateHaversineDistance, calculateFuelCost, estimateMinutes } from "@/services/tourRoutingService"
import { parseHours, visitFits, type TourWindow } from "@/services/tourHours"
import { parsePriceRange } from "@/services/placePrices"
export { parsePriceRange } from "@/services/placePrices"
import type {
  TourStop,
  TourVehicleConfig,
  DateTourVibe,
} from "@/types/tourPlanner"

export interface PlaceForSuggest {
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
}

export interface SuggestTourOptions {
  places: PlaceForSuggest[]
  budget: number
  vibe: DateTourVibe
  userCoord: { lat: number; lng: number }
  passengerCount: number
  window?: TourWindow
  vehicle?: TourVehicleConfig
  origin?: { lat: number; lng: number }
  dropoff?: { lat: number; lng: number }
  favoriteIds?: string[]
  seed?: number // Để reroll các combo khác nhau
  preferredArea?: string // "near_me" | "quan_1" | "binh_thanh_phu_nhuan" | "quan_3_10" | "thu_duc_di_an" | "quan_7" | "all"
}

export interface SuggestTourResult {
  stops: TourStop[]
  estimatedFuelCost: number
  estimatedFoodCost: number
  remainingBudget: number
  summaryText: string
}
export function categorizePlace(place: PlaceForSuggest) {
  const text = (place.name + " " + (place.badge || "")).normalize("NFC").toLowerCase()
  if (/ăn vặt|đường phố|gà rán|xôi|bánh tráng|cá viên|bánh mì|xiên que|(?:^|\s)ốc(?:\s|$)/.test(text)) return "street_snack"
  if (/caf[eé]|coffee|cà phê|trà(?:\s|$)|chè|dessert|bánh ngọt|bánh kem|bông lan|kem|highlands|luk cha|tea\b/.test(text)) return "cafe_dessert"
  return "main_meal"
}

const areas: Record<string, RegExp> = {
  thu_duc_di_an: /thủ đức|dĩ an|bình dương|quận (9|2)\b/,
  quan_1: /quận 1\b|bến nghé|bến thành/,
  binh_thanh_phu_nhuan: /bình thạnh|phú nhuận/,
  quan_3_10: /quận (3|10)\b/,
  quan_7: /quận 7\b|tân phong|phú mỹ hưng/,
}

export function makeTourStop(p: PlaceForSuggest): TourStop | null {
  if (typeof p.latitude !== "number" || typeof p.longitude !== "number" ||
      !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude) ||
      Math.abs(p.latitude) > 90 || Math.abs(p.longitude) > 180 ||
      (!p.latitude && !p.longitude)) return null
  const role = categorizePlace(p)
  return {
    placeId: p.id,
    placeName: p.name,
    address: p.address || p.district || "",
    coordinate: { lat: p.latitude, lng: p.longitude },
    category: p.badge || "Ẩm thực",
    imageUrl: p.image,
    priceRange: p.price_range || undefined,
    hours: p.hours?.trim() || undefined,
    estimatedCostPerPerson: parsePriceRange(p.price_range).avgPrice,
    selectedDishes: Array.isArray(p.menu_items)
      ? p.menu_items.slice(0, 2).map(m => m?.name || m?.dishName).filter(Boolean) : [],
    estimatedTimeMinutes: role === "main_meal" ? 60 : role === "street_snack" ? 30 : 45,
  }
}

export function suggestTourByBudget({
  places, budget, vibe, userCoord, passengerCount, seed = 0, preferredArea = "near_me",
  origin = userCoord, dropoff = userCoord, favoriteIds = [], window,
  vehicle = { vehicleType: "motorbike", vehicleCount: 1, passengerCount,
    fuelConsumptionPer100km: 2.2, fuelPricePerLiter: 23000 },
}: SuggestTourOptions): SuggestTourResult {
  const distance = calculateHaversineDistance
  const favorites = new Set(favoriteIds)
  const seen = new Set<string>()
  const candidates = places.flatMap(p => {
    if (seen.has(p.id)) return []
    const stop = makeTourStop(p)
    if (!stop) return []
    const km = distance(userCoord, stop.coordinate)
    const address = [p.district, p.address].join(" ").toLowerCase().replace(/\bq\.?\s*(\d+)/g, "quận $1")
    if (preferredArea === "near_me" && km > 15) return []
    if (areas[preferredArea] && !areas[preferredArea].test(address)) return []
    seen.add(p.id)
    const premium = /steak|view|rooftop|sang trọng|lãng mạn|fine dining|riverside|bistro|đẹp/i.test(p.name + " " + p.badge)
    const bonus = (favorites.has(p.id) ? 4 : 0) + (vibe === "romantic_luxury" && premium ? 6 : 0)
    return [{ stop, km, role: categorizePlace(p), bonus, hours: parseHours(stop.hours),
      food: stop.estimatedCostPerPerson! * Math.max(1, passengerCount) }]
  }).sort((a, b) => a.km - b.km)

  const street = vibe === "street_food"
  const first = candidates.filter(c => street ? c.role !== "main_meal" : c.role === "main_meal")
  const second = street ? first : candidates.filter(c => c.role === "cafe_dessert")
  const pickup = distance(origin, userCoord)
  const home = distance(dropoff, origin)
  const fixedKm = pickup + home
  const pickupMinutes = estimateMinutes(pickup)
  let timeRejected = false
  type Choice = { stops: TourStop[]; score: number; food: number; fuel: number }
  const choices: Choice[] = []
  let minimum = Infinity

  function consider(group: typeof candidates) {
    const food = group.reduce((sum, c) => sum + c.food, 0)
    if (food > budget && food >= minimum) return
    // Keep the meal first when possible. Try the other orders if a visit would not fit.
    const [a, b, c] = group
    const orders = !window ? [group] : c
      ? [group, [a,c,b], [b,a,c], [b,c,a], [c,a,b], [c,b,a]]
      : [group, [b,a]]
    for (const order of orders) {
      const lastKm = distance(order[order.length - 1].stop.coordinate, dropoff)
      let km = fixedKm + lastKm
      let elapsed = pickupMinutes
      let possible = true
      for (let i = 0; i < order.length; i++) {
        const item = order[i]
        const leg = i ? distance(order[i - 1].stop.coordinate, item.stop.coordinate) : item.km
        km += leg
        if (window) {
          elapsed += estimateMinutes(leg)
          if (!visitFits(item.hours, window.start + elapsed, item.stop.estimatedTimeMinutes)) possible = false
          elapsed += item.stop.estimatedTimeMinutes
        }
      }
      const fuel = calculateFuelCost(km * 1.35, vehicle)
      minimum = Math.min(minimum, food + fuel)
      if (food + fuel > budget) continue
      if (window && (!possible || elapsed + estimateMinutes(lastKm) + estimateMinutes(home) > window.available)) {
        timeRejected = true
        continue
      }
      const score = km - order.reduce((sum, item) => sum + item.bonus, 0)
        - (order.length === 3 ? 2 : 0) + (window ? order.filter(item => !item.hours).length : 0)
      if (choices.length === 12 && score >= choices[11].score) return
      choices.push({ stops: order.map(item => item.stop), food, fuel, score })
      choices.sort((a, b) => a.score - b.score)
      if (choices.length > 12) choices.pop()
      return
    }
  }

  // Xét mọi cặp. Chỉ mở rộng những cặp gần nhất để tránh duyệt toàn bộ bộ ba.
  first.forEach((a, i) => {
    for (let j = street ? i + 1 : 0; j < second.length; j++) {
      const b = second[j]
      consider([a, b])
      if (street && j < 36 && a.food + b.food < budget) {
        for (let k = j + 1; k < Math.min(36, second.length); k++) consider([a, b, second[k]])
      }
    }
  })
  const selected = choices[Math.abs(seed) % choices.length]
  const money = (n: number) => n.toLocaleString("vi-VN") + "đ"
  if (!selected) {
    return { stops: [], estimatedFuelCost: 0, estimatedFoodCost: 0, remainingBudget: budget,
      summaryText: timeRejected
        ? "Chưa có nhóm quán vừa ngân sách và khung giờ. Hãy đổi giờ đi, nới giờ về hoặc chọn từng quán."
        : Number.isFinite(minimum)
        ? "Cần khoảng " + money(minimum) + " cho lựa chọn này, gồm cả xăng. Hãy tăng ngân sách hoặc đổi phong cách."
        : "Chưa đủ quán phù hợp. Hãy đổi khu vực, phong cách hoặc tự thêm quán." }
  }
  const { stops, food, fuel } = selected
  return { stops, estimatedFoodCost: food, estimatedFuelCost: fuel, remainingBudget: budget - food - fuel,
    summaryText: "Ăn uống " + money(food) + " · Xăng dự kiến " + money(fuel) + " · Còn " + money(budget - food - fuel) }
}

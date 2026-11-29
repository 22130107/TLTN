import { calculateHaversineDistance } from "@/services/tourRoutingService"
import type {
  TourStop,
  DateTourVibe,
} from "@/types/tourPlanner"

export interface PlaceForSuggest {
  id: string
  name: string
  address?: string
  latitude?: number
  longitude?: number
  image?: string
  badge?: string
  price_range?: string | null
  menu_items?: any
}

export interface SuggestTourOptions {
  places: PlaceForSuggest[]
  budget: number
  vibe: DateTourVibe
  userCoord: { lat: number; lng: number }
  passengerCount: number
  seed?: number // Để reroll các combo khác nhau
}

export interface SuggestTourResult {
  stops: TourStop[]
  estimatedFoodCost: number
  remainingBudget: number
  summaryText: string
}

/**
 * Trích xuất khoảng giá min, max và trung bình từ chuỗi price_range (ví dụ "40.000₫ - 85.000₫")
 */
export function parsePriceRange(priceRange?: string | null): {
  minPrice: number
  maxPrice: number
  avgPrice: number
} {
  if (!priceRange || typeof priceRange !== "string") {
    return { minPrice: 35000, maxPrice: 75000, avgPrice: 55000 }
  }

  const numbers = priceRange
    .split("-")
    .map((part) => {
      const clean = part.replace(/[^\d]/g, "")
      return parseInt(clean, 10)
    })
    .filter((n) => !isNaN(n) && n > 0)

  if (numbers.length >= 2) {
    const min = Math.min(numbers[0], numbers[1])
    const max = Math.max(numbers[0], numbers[1])
    return {
      minPrice: min,
      maxPrice: max,
      avgPrice: Math.round((min + max) / 2),
    }
  } else if (numbers.length === 1) {
    return {
      minPrice: numbers[0],
      maxPrice: numbers[0],
      avgPrice: numbers[0],
    }
  }

  return { minPrice: 35000, maxPrice: 75000, avgPrice: 55000 }
}

/**
 * Phân loại quán ăn theo vai trò trong chuyến đi
 */
export function categorizePlace(
  place: PlaceForSuggest,
): "main_meal" | "cafe_dessert" | "street_snack" {
  const text = `${place.name} ${place.badge || ""}`.toLowerCase()

  // Cà phê / Tráng miệng
  if (
    text.includes("cafe") ||
    text.includes("cà phê") ||
    text.includes("trà sữa") ||
    text.includes("trà") ||
    text.includes("chè") ||
    text.includes("dessert") ||
    text.includes("bánh") ||
    text.includes("kem") ||
    text.includes("highlands") ||
    text.includes("luk cha")
  ) {
    return "cafe_dessert"
  }

  // Ăn vặt đường phố
  if (
    text.includes("ăn vặt") ||
    text.includes("gà rán") ||
    text.includes("xôi") ||
    text.includes("bánh tráng") ||
    text.includes("cá viên") ||
    text.includes("bánh mì")
  ) {
    return "street_snack"
  }

  // Bữa chính (cơm, mì, bún, lẩu, nướng, steak, món việt...)
  return "main_meal"
}

/**
 * Thuật toán tự động tìm và gợi ý danh sách quán ăn tối ưu theo ngân sách
 */
export function suggestTourByBudget({
  places,
  budget,
  vibe,
  userCoord,
  passengerCount,
  seed = 0,
}: SuggestTourOptions): SuggestTourResult {
  const safePassengers = Math.max(1, passengerCount)
  // Dự phòng tiền xăng ước tính ~25.000đ
  const estimatedFuelReserve = 25000
  const maxFoodBudget = Math.max(50000, budget - estimatedFuelReserve)

  // 1. Lọc các quán có tọa độ hợp lệ và tính khoảng cách tới người dùng
  const validPlaces = places.filter(
    (p) =>
      typeof p.latitude === "number" &&
      typeof p.longitude === "number" &&
      p.latitude > 0 &&
      p.longitude > 0,
  )

  const placesWithMeta = validPlaces.map((p) => {
    const dist = calculateHaversineDistance(userCoord, {
      lat: p.latitude!,
      lng: p.longitude!,
    })
    const pricing = parsePriceRange(p.price_range)
    const role = categorizePlace(p)
    return {
      place: p,
      distanceKm: dist,
      role,
      avgPricePerPerson: pricing.avgPrice,
      totalCost: pricing.avgPrice * safePassengers,
    }
  })

  // Sắp xếp ưu tiên các quán gần khu vực đón / xuất phát (trong bán kính 12km)
  placesWithMeta.sort((a, b) => a.distanceKm - b.distanceKm)

  const mainMeals = placesWithMeta.filter((p) => p.role === "main_meal")
  const cafeDesserts = placesWithMeta.filter(
    (p) => p.role === "cafe_dessert",
  )
  const snacks = placesWithMeta.filter(
    (p) => p.role === "street_snack" || p.role === "cafe_dessert",
  )

  let pickedPlaces: typeof placesWithMeta = []

  // 2. Lựa chọn combo theo phong cách (Vibe)
  if (vibe === "classic_combo") {
    // 1 Bữa chính + 1 Cà phê / Tráng miệng chill
    // Dùng seed để xáo trộn cho phép reroll
    const mainCandidates = mainMeals.filter(
      (m) => m.totalCost < maxFoodBudget * 0.75,
    )
    const cafeCandidates = cafeDesserts.filter(
      (c) => c.totalCost < maxFoodBudget * 0.5,
    )

    const mainPool = mainCandidates.length > 0 ? mainCandidates : mainMeals
    const cafePool =
      cafeCandidates.length > 0 ? cafeCandidates : cafeDesserts

    const mainIdx = seed % Math.max(1, Math.min(6, mainPool.length))
    const cafeIdx = (seed + 1) % Math.max(1, Math.min(6, cafePool.length))

    const chosenMain = mainPool[mainIdx]
    const chosenCafe = cafePool[cafeIdx]

    if (chosenMain) pickedPlaces.push(chosenMain)
    if (chosenCafe && chosenCafe.place.id !== chosenMain?.place.id) {
      pickedPlaces.push(chosenCafe)
    }
  } else if (vibe === "street_food") {
    // 2 - 3 Quán ăn vặt, trà sữa đường phố
    const snackPool = snacks.length > 0 ? snacks : placesWithMeta
    const poolSize = Math.max(1, Math.min(8, snackPool.length))

    const idx1 = seed % poolSize
    const idx2 = (seed + 1) % poolSize
    const idx3 = (seed + 2) % poolSize

    const p1 = snackPool[idx1]
    const p2 = snackPool[idx2]
    const p3 = snackPool[idx3]

    if (p1) pickedPlaces.push(p1)
    if (p2 && p2.place.id !== p1?.place.id) pickedPlaces.push(p2)
    if (
      p3 &&
      p3.place.id !== p1?.place.id &&
      p3.place.id !== p2?.place.id &&
      (p1?.totalCost || 0) + (p2?.totalCost || 0) + p3.totalCost <= maxFoodBudget
    ) {
      pickedPlaces.push(p3)
    }
  } else {
    // romantic_luxury: Chọn 1 quán không gian đẹp / lẩu / nướng / steak chất lượng cao + 1 quán cafe đẹp
    const luxuryMain = mainMeals.filter(
      (m) =>
        m.totalCost <= maxFoodBudget * 0.85 ||
        (m.place.badge && m.place.badge.includes("đẹp")),
    )
    const luxuryCafe = cafeDesserts.filter(
      (c) => c.totalCost <= maxFoodBudget * 0.4,
    )

    const mainPool = luxuryMain.length > 0 ? luxuryMain : mainMeals
    const cafePool = luxuryCafe.length > 0 ? luxuryCafe : cafeDesserts

    const mIdx = seed % Math.max(1, Math.min(4, mainPool.length))
    const cIdx = (seed + 2) % Math.max(1, Math.min(4, cafePool.length))

    if (mainPool[mIdx]) pickedPlaces.push(mainPool[mIdx])
    if (cafePool[cIdx] && cafePool[cIdx].place.id !== mainPool[mIdx]?.place.id) {
      pickedPlaces.push(cafePool[cIdx])
    }
  }

  // Fallback nếu không chọn được quán nào
  if (pickedPlaces.length === 0 && placesWithMeta.length > 0) {
    pickedPlaces.push(placesWithMeta[0])
    if (placesWithMeta.length > 1) pickedPlaces.push(placesWithMeta[1])
  }

  // 3. Chuyển đổi thành TourStop format
  const stops: TourStop[] = pickedPlaces.map((item) => {
    const p = item.place
    let defaultDishes: string[] = []
    if (p.menu_items && Array.isArray(p.menu_items)) {
      defaultDishes = p.menu_items
        .slice(0, 2)
        .map((m: any) => m.name || m.dishName || "")
        .filter(Boolean)
    }

    return {
      placeId: p.id,
      placeName: p.name,
      address: p.address || "TP. Hồ Chí Minh",
      coordinate: {
        lat: p.latitude || 10.7769,
        lng: p.longitude || 106.7009,
      },
      category: p.badge || (item.role === "cafe_dessert" ? "Cà phê & Tráng miệng" : "Bữa chính"),
      imageUrl: p.image,
      priceRange: p.price_range || undefined,
      estimatedCostPerPerson: item.avgPricePerPerson,
      selectedDishes: defaultDishes,
      estimatedTimeMinutes: item.role === "cafe_dessert" ? 45 : 60,
    }
  })

  const estimatedFoodCost = pickedPlaces.reduce(
    (sum, item) => sum + item.totalCost,
    0,
  )
  const remainingBudget = Math.max(0, budget - estimatedFoodCost - estimatedFuelReserve)

  const summaryText = `Đã chọn ${stops.length} điểm (${stops.map((s) => s.placeName).join(" → ")}). Ước tính ăn uống ~${estimatedFoodCost.toLocaleString()}đ, dự phòng xăng ~${estimatedFuelReserve.toLocaleString()}đ.`

  return {
    stops,
    estimatedFoodCost,
    remainingBudget,
    summaryText,
  }
}

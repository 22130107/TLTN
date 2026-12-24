import test from "node:test"
import { tourWindow } from "../src/services/tourHours.ts"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
registerHooks({
  resolve(name, context, next) {
    if (["placePrices", "tourHours", "tourRoutingService"].some(file => name === "@/services/" + file)) {
      return next(new URL("../src/" + name.slice(2) + ".ts", import.meta.url).href, context)
    }
    return next(name, context)
  },
})
const { makeTourStop, parsePriceRange, suggestTourByBudget, categorizePlace } = await import("../src/services/tourBudgetSuggester.ts")
const place = (name, price_range, latitude, district = "Quận 1") => ({
  id: name, name, price_range, latitude, longitude: 106.7, district,
})
const meal = place("Cơm tấm", "40.000₫ - 60.000₫", 10.771)
const tea = place("Trà sữa", "30–50k", 10.772)
test("phân biệt quán ốc với tên địa danh Phú Quốc", () => {
  assert.equal(categorizePlace({ name: "Tiệm trà sữa Phú Quốc" }), "cafe_dessert")
  assert.equal(categorizePlace({ name: "Quán Ốc Hương" }), "street_snack")
})
const input = {
  userCoord: { lat: 10.77, lng: 106.7 }, passengerCount: 2, budget: 210000,
  vibe: "classic_combo", places: [meal, tea],
}

test("đọc khoảng giá Việt Nam và dùng chung mức giá cho quán thêm tay", () => {
  assert.equal(parsePriceRange("40.000₫ - 85.000₫").avgPrice, 62500)
  assert.equal(parsePriceRange("25.000đ").avgPrice, 25000)
  assert.equal(parsePriceRange(null).avgPrice, 55000)
  assert.equal(parsePriceRange("40k – 70K").avgPrice, 55000)
  assert.equal(makeTourStop(tea).estimatedCostPerPerson, 40000)
  assert.equal(makeTourStop({ ...meal, latitude: null }), null)
})

test("tìm cặp vừa túi tiền dù quán gần nhất đắt, tính cả lượt đi đón và về", () => {
  const result = suggestTourByBudget({ ...input, places: [place("Bún", "200k", 10.77), meal, tea] })
  assert.equal(result.estimatedFoodCost, 180000)
  assert.ok(result.estimatedFuelCost > 0)
  assert.equal(result.remainingBudget, 30000 - result.estimatedFuelCost)
  assert.equal(suggestTourByBudget({ ...input, budget: 180000 }).stops.length, 0)
  assert.equal(suggestTourByBudget({ ...input, origin: {lat: 11.1, lng: 106.7} }).stops.length, 0)
  assert.equal(suggestTourByBudget({ ...input, passengerCount: 3 }).stops.length, 0)
})

test("giữ đúng khu vực kể cả khi thiếu quán", () => {
  assert.equal(suggestTourByBudget({ ...input, preferredArea: "quan_1",
    places: [meal, { ...tea, district: "Quận 10" }] }).stops.length, 0)
  assert.equal(suggestTourByBudget({ ...input, places: [meal, { ...tea, latitude: 11.5 }] }).stops.length, 0)
})

test("ưu tiên quán đã lưu hoặc quán có view khi đổi phong cách", () => {
  const special = place("Bistro view sông", "50k", 10.78)
  const options = { ...input, places: [meal, special, tea] }
  assert.equal(suggestTourByBudget(options).stops[0].placeId, meal.id)
  assert.equal(suggestTourByBudget({ ...options, favoriteIds: [special.id] }).stops[0].placeId, special.id)
  assert.equal(suggestTourByBudget({ ...options, vibe: "romantic_luxury" }).stops[0].placeId, special.id)
  assert.equal(suggestTourByBudget({ ...options, seed: 1 }).stops[0].placeId, special.id)
})

test("đổi thứ tự khi quán trà sắp đóng và tính cả lượt về", () => {
  const places = [{ ...meal, hours: "18:30 - 22:00" }, { ...tea, hours: "9:00 - 18:50" }]
  const suggest = end => suggestTourByBudget({ ...input, places, window: tourWindow("18:00", end) })
  assert.deepEqual(suggest("19:54").stops.map(s => s.placeId), [tea.id, meal.id])
  assert.equal(suggest("19:53").stops.length, 0)
  assert.match(suggest("19:53").summaryText, /khung giờ/)
  assert.equal(suggestTourByBudget({
    ...input, places, window: tourWindow("20:00", "23:30"),
  }).stops.length, 0)
})

test("tour ăn vặt không lặp quán, tôn trọng ngân sách khi đổi gợi ý", () => {
  const places = [tea, tea, place("Bánh tráng", "20k", 10.772), place("Bánh mì", "25k", 10.773)]
  for (let seed = 0; seed < 5; seed++) {
    const result = suggestTourByBudget({ ...input, places, budget: 140000, vibe: "street_food", seed })
    assert.equal(result.stops.length, 2)
    assert.equal(new Set(result.stops.map(s => s.placeId)).size, 2)
    assert.ok(result.estimatedFoodCost + result.estimatedFuelCost <= 140000)
  }
})

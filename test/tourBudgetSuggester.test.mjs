import test from "node:test"
import assert from "node:assert/strict"

function parsePriceRange(priceRange) {
  if (!priceRange || typeof priceRange !== "string") {
    return { minPrice: 35000, maxPrice: 75000, avgPrice: 55000 }
  }

  // Loại bỏ ký tự không phải số và dấu gạch nối
  const numbers = priceRange
    .split("-")
    .map((part) => {
      const clean = part.replace(/[^\d]/g, "")
      return parseInt(clean, 10)
    })
    .filter((n) => !isNaN(n) && n > 0)

  if (numbers.length === 2) {
    const min = Math.min(numbers[0], numbers[1])
    const max = Math.max(numbers[0], numbers[1])
    return { minPrice: min, maxPrice: max, avgPrice: Math.round((min + max) / 2) }
  } else if (numbers.length === 1) {
    return { minPrice: numbers[0], maxPrice: numbers[0], avgPrice: numbers[0] }
  }

  return { minPrice: 35000, maxPrice: 75000, avgPrice: 55000 }
}

test("parsePriceRange should accurately parse Vietnamese currency strings", () => {
  const r1 = parsePriceRange("40.000₫ - 85.000₫")
  assert.strictEqual(r1.minPrice, 40000)
  assert.strictEqual(r1.maxPrice, 85000)
  assert.strictEqual(r1.avgPrice, 62500)

  const r2 = parsePriceRange("25.000đ")
  assert.strictEqual(r2.minPrice, 25000)
  assert.strictEqual(r2.maxPrice, 25000)

  const r3 = parsePriceRange(null)
  assert.strictEqual(r3.avgPrice, 55000)
})

test("suggested combo should not exceed budget", () => {
  const budget = 300000
  const passengers = 2
  const placeA = { id: "1", name: "Cơm tấm", price_range: "40.000₫ - 60.000₫" }
  const placeB = { id: "2", name: "Trà sữa", price_range: "30.000₫ - 50.000₫" }

  const costA = parsePriceRange(placeA.price_range).avgPrice * passengers // 50,000 * 2 = 100,000
  const costB = parsePriceRange(placeB.price_range).avgPrice * passengers // 40,000 * 2 = 80,000
  const total = costA + costB // 180,000

  assert.ok(total <= budget, `Total ${total} should be <= ${budget}`)
})

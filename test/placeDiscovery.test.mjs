import test from "node:test"
import assert from "node:assert/strict"
import { priceBand, parsePriceRange } from "../src/services/placePrices.ts"
import { readPlacePages } from "../src/services/placePages.ts"

test("phân nhóm giá theo chi phí trung bình, không nhận nhầm 150.000 thành 50.000", () => {
  assert.equal(priceBand("150.000₫ - 280.000₫"), "200k-300k")
  assert.equal(priceBand("70.000₫ - 115.000₫"), "duoi-100k")
  assert.equal(priceBand("80k – 180k"), "100k-200k")
  assert.equal(priceBand("Trên 300k"), "tren-300k")
  assert.equal(priceBand("Dưới 100k"), "duoi-100k")
  assert.equal(parsePriceRange("150.000₫ - 280.000₫").avgPrice, 215000)
})

test("đọc đủ các trang, kể cả khi Supabase áp giới hạn nhỏ hơn kích thước yêu cầu", async () => {
  const places = Array.from({length:1086}, (_, i) => i)
  for (const cap of [200, 1000]) {
    const all = await readPlacePages(async (from, to) => ({
      count: places.length,
      error: null,
      data: places.slice(from, Math.min(to + 1, from + cap)),
    }))
    assert.deepEqual(all, places)
  }
  await assert.rejects(readPlacePages(async () => ({error: new Error("offline")})), /offline/)
})

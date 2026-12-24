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

  const parts = priceRange.toLowerCase().match(/\d+(?:[., ]\d{3})*\s*(?:k|nghìn|ngàn)?/g) ?? []
  const numbers = parts.slice(0, 2).map(part => {
    const amount = Number(part.replace(/\D/g, ""))
    return amount < 1000 && /k|nghìn|ngàn/.test(priceRange.toLowerCase()) ? amount * 1000 : amount
  }).filter(n => n > 0 && Number.isFinite(n))
  if (!numbers.length) return parsePriceRange(null)
  const minPrice = Math.min(...numbers), maxPrice = Math.max(...numbers)
  return { minPrice, maxPrice, avgPrice: Math.round((minPrice + maxPrice) / 2) }
}

export function priceBand(value: string) {
  if (/^(dưới|<)\s*100\s*k/i.test(value)) return "duoi-100k"
  if (/^(trên|>)\s*300\s*k/i.test(value)) return "tren-300k"
  const { avgPrice } = parsePriceRange(value)
  if (avgPrice < 100000) return "duoi-100k"
  if (avgPrice < 200000) return "100k-200k"
  if (avgPrice <= 300000) return "200k-300k"
  return "tren-300k"
}

import test from "node:test"
import assert from "node:assert/strict"

// Mock các hàm tính toán cơ bản để test logic
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

function calculateFuelCost(distanceKm, consumptionPer100km, pricePerLiter, vehicleCount) {
  return Math.round((distanceKm / 100) * consumptionPer100km * pricePerLiter * vehicleCount)
}

function permute(arr) {
  if (arr.length <= 1) return [arr]
  const result = []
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

function optimizeTourStops(startCoord, endCoord, stops) {
  if (stops.length <= 1) return stops
  const permutations = permute(stops)
  let bestPerm = stops
  let minDistance = Infinity

  for (const perm of permutations) {
    let dist = 0
    let prev = startCoord
    for (const stop of perm) {
      dist += haversineKm(prev.lat, prev.lng, stop.coordinate.lat, stop.coordinate.lng)
      prev = stop.coordinate
    }
    dist += haversineKm(prev.lat, prev.lng, endCoord.lat, endCoord.lng)

    if (dist < minDistance) {
      minDistance = dist
      bestPerm = perm
    }
  }

  return bestPerm
}

test("haversine distance should calculate accurate distance in km", () => {
  // Khoảng cách giữa Chợ Bến Thành (10.7719, 106.6983) và Landmark 81 (10.7951, 106.7218) khoảng 3.5 - 4.0 km
  const dist = haversineKm(10.7719, 106.6983, 10.7951, 106.7218)
  assert.ok(dist > 3.0 && dist < 4.5, `Distance was ${dist}`)
})

test("calculateFuelCost should calculate correct fuel cost", () => {
  // 50km, xe máy 2.2L/100km, giá 23,000, 1 xe
  // 0.5 * 2.2 * 23000 = 25,300 VNĐ
  const cost = calculateFuelCost(50, 2.2, 23000, 1)
  assert.strictEqual(cost, 25300)
})

test("optimizeTourStops should reorder stops to achieve shortest total distance", () => {
  // Điểm bắt đầu: Tọa độ 10.0, 106.0
  // Điểm kết thúc: Tọa độ 10.3, 106.3
  // Stop A (gần điểm bắt đầu hơn): 10.1, 106.1
  // Stop B (gần điểm kết thúc hơn): 10.2, 106.2
  // Nếu thứ tự đưa vào là [Stop B, Stop A], thuật toán phải tối ưu thành [Stop A, Stop B]
  const start = { lat: 10.0, lng: 106.0 }
  const end = { lat: 10.3, lng: 106.3 }
  const stopA = { id: "A", coordinate: { lat: 10.1, lng: 106.1 } }
  const stopB = { id: "B", coordinate: { lat: 10.2, lng: 106.2 } }

  const optimized = optimizeTourStops(start, end, [stopB, stopA])
  assert.strictEqual(optimized[0].id, "A")
  assert.strictEqual(optimized[1].id, "B")
})

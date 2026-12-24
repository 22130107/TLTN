import test from "node:test"
import { parseHours, visitFits, tourWindow, checkTourHours } from "../src/services/tourHours.ts"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
registerHooks({
  resolve(name, context, next) {
    if (name === "@/services/tourHours" || name === "@/services/tourRoutingService") {
      return next(new URL("../src/" + name.slice(2) + ".ts", import.meta.url).href, context)
    }
    return next(name, context)
  },
})
const { calculateHaversineDistance, calculateFuelCost, optimizeTourStops, planFullTour } =
  await import("../src/services/tourRoutingService.ts")
import { getDistrictCoordinates } from "../src/utils/geolocation.ts"
import { buildTourSchedule, overlappingAppointments } from "../src/services/tourSchedule.ts"

const point = lat => ({ lat, lng: 106 })
const stop = (name, lat) => ({
  placeName: name, coordinate: point(lat), estimatedCostPerPerson: 50000, estimatedTimeMinutes: 30,
})
const origin = { coordinate: point(10) }
const lover = { isWithLover: true, pickupCoordinate: point(10.1), dropoffCoordinate: point(10.1) }
const vehicle = { passengerCount: 2, fuelPricePerLiter: 23000, vehicleCount: 1, fuelConsumptionPer100km: 2.2 }

test("giờ mở cửa theo ca, qua đêm và giờ không xác định", () => {
  const split = parseHours("8h - 11h30, 17:00 – 22:00 hàng ngày")
  assert.ok(split)
  assert.ok(visitFits(split, 660, 30))
  assert.ok(!visitFits(split, 660, 31))
  assert.ok(!visitFits(split, 800, 15))
  assert.ok(visitFits(parseHours("24/7"), 1430, 90))
  const night = parseHours("19:00 - 02:00")
  assert.ok(visitFits(night, 1420, 60))
  assert.ok(visitFits(night, 30, 90))
  assert.ok(!visitFits(night, 1460, 101))
  assert.equal(parseHours("T2-T6 09:00 - 17:00"), null)
  assert.equal(parseHours("08:00 - 25:00"), null)
  assert.equal(tourWindow("18:00", "18:00"), null)
  assert.equal(tourWindow("22:00", "00:30").available, 150)
})

test("ưu tiên giờ đóng cửa và kiểm tra lại khi thời gian thực tế dài hơn dự tính", () => {
  const a = stop("A",10.01)
  const b = { ...stop("B",10.02), hours: "09:00 - 18:40" }
  const window = tourWindow("18:00", "19:30")
  const sorted = optimizeTourStops(point(10), point(10.03), [a,b], window)
  assert.deepEqual(sorted, [b,a])
  const result = checkTourHours({
    orderedStops: sorted, arrivalMinutes: [15, 65], totalDurationMinutes: 45, totalActivityMinutes: 60,
  }, window)
  assert.deepEqual(result, {visits:["closed","unknown"], overtime:15, fits:false})
})

test("khoảng cách và tiền xăng", () => {
  const km = calculateHaversineDistance({ lat: 10.7719, lng: 106.6983 }, { lat: 10.7951, lng: 106.7218 })
  assert.ok(km > 3 && km < 4.5)
  assert.equal(calculateFuelCost(50, vehicle), 25300)
})

test("tối ưu nhiều điểm không thay đổi danh sách đầu vào", () => {
  for (const count of [2, 6, 40]) {
    const stops = Array.from({ length: count }, (_, i) => stop(String(i), 10 + (count - i) / 100))
    const sorted = optimizeTourStops(point(10), point(11), stops)
    assert.deepEqual(sorted, [...stops].reverse())
    assert.equal(stops[0].placeName, "0")
  }
})

test("tính giờ đón, quán trùng vị trí, qua năm mới và trả khách từ một lần định tuyến", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    routes: [{ legs: [5, 10, 12, 8].map(minutes => ({
      duration: minutes * 60, distance: 2000,
      steps: [{ geometry: { coordinates: [[106, 10], [106, 10.1]] } }],
    })) }],
  }))
  const result = await planFullTour(origin, lover, [stop("A", 10.2), stop("B", 10.2)], vehicle)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(result.estimatedSegments, 0)
  assert.deepEqual(result.arrivalMinutes, [15, 45])
  assert.equal(result.totalDistanceKm, 8)
  assert.equal(result.totalDurationMinutes, 35)
  assert.equal(result.totalEstimatedCost, 200000 + calculateFuelCost(8, vehicle))
  assert.deepEqual(result.fullRoutePolyline[0], [10, 106])
  const plan = buildTourSchedule(result, "2026-12-31", "23:25")
  assert.equal(plan.stops[0].timeSlot, "23:40 - 00:10 (+1 ngày)")
  assert.equal(plan.stops[1].scheduledDate, "2027-01-01")
  assert.equal(plan.stops[1].timeSlot, "00:10 - 00:40")
  assert.deepEqual(plan.finish, { date: "2027-01-01", time: "01:00" })
  assert.equal(buildTourSchedule(result, "2026-12-31", ""), null)
})

test("khi mất mạng vẫn tôn trọng thứ tự thủ công và dùng thời lượng từng chặng", async t => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("offline") })
  const stops = [stop("A", 10.3), stop("B", 10.2), stop("C", 10.4)]
  const result = await planFullTour(origin, {isWithLover: false}, stops, vehicle, false)
  assert.deepEqual(result.orderedStops, stops)
  assert.equal(result.estimatedSegments, 4)
  assert.equal(result.arrivalMinutes[1], result.segments[0].durationMinutes + 30 + result.segments[1].durationMinutes)
})

test("điểm đón tại quận 10, 11, 12 không bị đặt nhầm vào quận 1", () => {
  for (const name of ["Quận 10", "Quan 11", "Q.12"]) {
    assert.notDeepEqual(getDistrictCoordinates(name), getDistrictCoordinates("Quận 1"))
  }
})

test("cảnh báo cả lịch hẹn giao ngày, bỏ qua điểm đã ghé và giờ nối tiếp", () => {
  const slot = { date: "2027-01-01", time: "00:00 - 00:30", status: "upcoming" }
  const previous = { ...slot, date: "2026-12-31", time: "23:40 - 00:45 (+1 ngày)" }
  const next = { ...slot, time: "01:00 - 02:00" }
  const current = { ...slot, time: "0:40 - 1:30" }
  assert.deepEqual(overlappingAppointments(
    [slot, previous, next, current, { ...current, status: "completed" }],
    slot.date, "00:30", 30,
  ), [previous, current])
})

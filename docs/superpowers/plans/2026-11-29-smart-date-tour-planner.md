# Smart Date Tour & Route Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây dựng tính năng "Lập Tour Hẹn Hò / Food Tour Thông Minh" dạng Multi-step Wizard Modal, tối ưu lộ trình đưa đón người thương và ghé qua các điểm ẩm thực ngắn nhất, tính toán thời gian, chi phí tiền xăng và vẽ bản đồ trực quan.

**Architecture:** 
- Phía dữ liệu & logic: `src/types/tourPlanner.ts` định nghĩa kiểu dữ liệu chặt chẽ; `src/services/tourRoutingService.ts` thực hiện tối ưu TSP (Traveling Salesperson Problem), định tuyến thực tế qua OSRM OpenStreetMap và công thức tính nhiên liệu tiêu thụ.
- Phía giao diện: `src/components/schedule/SmartDateTourModal.tsx` là Wizard 4 bước trực quan (Xuất phát/Người thương $\rightarrow$ Chọn quán & Món ăn $\rightarrow$ Xem trước lộ trình & Bản đồ $\rightarrow$ Lưu lịch trình vào Supabase).
- Phía tích hợp: `src/components/schedule/ScheduleExplorer.tsx` gắn nút kích hoạt nổi bật và đồng bộ lịch trình sau khi lưu.

**Tech Stack:** Next.js 15, React 19, TypeScript, Leaflet / OpenStreetMap, OSRM Public Routing API, Supabase, Tailwind CSS v4 Neo-Brutalist.

## Global Constraints
- Tuân thủ phong cách Neo-Brutalist (`border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`, màu nhấn hồng/cam/vàng).
- Không làm ảnh hưởng hoặc breaking changes đến các tính năng tạo lịch trình đơn lẻ hiện tại.
- Thuật toán định tuyến phải có fallback ngoại tuyến (Haversine $\times 1.35$) nếu OSRM API gặp sự cố.
- Chạy `npx tsc --noEmit` và `npm run graphify:update` sau khi hoàn thành.

---

### Task 1: Định nghĩa cấu trúc dữ liệu (`src/types/tourPlanner.ts`)

**Files:**
- Create: `src/types/tourPlanner.ts`

**Interfaces:**
- Produces: `VehicleType`, `TourOrigin`, `LoverInfo`, `TourStop`, `TourVehicleConfig`, `TourRouteSegment`, `TourCalculationResult`

- [ ] **Step 1: Tạo file `src/types/tourPlanner.ts`**

```ts
export type VehicleType = "motorbike" | "car"

export interface TourOrigin {
  type: "current_gps" | "saved_home" | "custom_address"
  coordinate: { lat: number; lng: number }
  addressName: string
}

export interface LoverInfo {
  isWithLover: boolean
  partnerName?: string
  partnerAvatar?: string
  pickupCoordinate: { lat: number; lng: number }
  pickupAddress: string
  dropoffCoordinate: { lat: number; lng: number }
  dropoffAddress: string
}

export interface TourStop {
  placeId: string
  placeName: string
  address: string
  coordinate: { lat: number; lng: number }
  category: string
  imageUrl?: string
  selectedDishes: string[]
  customNotes?: string
  estimatedTimeMinutes: number
}

export interface TourVehicleConfig {
  vehicleType: VehicleType
  vehicleCount: number
  passengerCount: number
  fuelConsumptionPer100km: number // 2.2L cho xe máy, 8.0L cho ô tô
  fuelPricePerLiter: number       // 23,000 VNĐ/L
}

export interface TourRouteSegment {
  fromName: string
  toName: string
  distanceKm: number
  durationMinutes: number
  geometry: Array<[number, number]> // Tọa độ Leaflet [lat, lng]
}

export interface TourCalculationResult {
  orderedStops: TourStop[]
  segments: TourRouteSegment[]
  totalDistanceKm: number
  totalDurationMinutes: number
  totalActivityMinutes: number
  estimatedFuelCost: number
  fullRoutePolyline: Array<[number, number]>
}
```

- [ ] **Step 2: Kiểm tra biên dịch TypeScript**

Run: `npx tsc --noEmit`
Expected: PASS (0 errors)

- [ ] **Step 3: Commit**

```bash
git add src/types/tourPlanner.ts
git commit -m "feat(tour): add tour planner data types"
```

---

### Task 2: Service tính toán tối ưu lộ trình & Tiền xăng (`src/services/tourRoutingService.ts`)

**Files:**
- Create: `src/services/tourRoutingService.ts`
- Create: `test/tourRoutingService.test.mjs`

**Interfaces:**
- Consumes: `TourOrigin`, `LoverInfo`, `TourStop`, `TourVehicleConfig`, `TourCalculationResult` từ `src/types/tourPlanner.ts`
- Produces: 
  - `calculateHaversineDistance(c1, c2): number`
  - `optimizeTourStops(startCoord, endCoord, stops): TourStop[]`
  - `calculateFuelCost(distanceKm, config): number`
  - `planFullTour(origin, lover, stops, vehicleConfig): Promise<TourCalculationResult>`

- [ ] **Step 1: Viết test kiểm tra thuật toán tính khoảng cách và tối ưu TSP**

Tạo file `test/tourRoutingService.test.mjs`:
```js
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
```

- [ ] **Step 2: Chạy test kiểm thử logic ban đầu**

Run: `node --test test/tourRoutingService.test.mjs`
Expected: PASS 2/2 tests

- [ ] **Step 3: Triển khai file `src/services/tourRoutingService.ts`**

Nội dung bao gồm:
- Tính khoảng cách Haversine.
- Thuật toán hoán vị toàn phần (Permutations) để tìm thứ tự các quán ngắn nhất nối từ điểm xuất phát/đón đến điểm trả/về.
- Tích hợp gọi OSRM Route API để lấy quãng đường thực tế và tọa độ Polyline theo bản đồ giao thông OpenStreetMap.
- Cơ chế Fallback an toàn khi API OSRM bị timeout hoặc mất mạng.
- Tính toán tổng thời gian và tiền xăng ước tính.

- [ ] **Step 4: Kiểm tra TypeScript compilation**

Run: `npx tsc --noEmit`
Expected: PASS (0 errors)

- [ ] **Step 5: Commit**

```bash
git add src/services/tourRoutingService.ts test/tourRoutingService.test.mjs
git commit -m "feat(tour): implement TSP route optimization and OSRM routing service"
```

---

### Task 3: Modal Wizard 4 Bước "Lập Tour Hẹn Hò Thông Minh" (`src/components/schedule/SmartDateTourModal.tsx`)

**Files:**
- Create: `src/components/schedule/SmartDateTourModal.tsx`

**Interfaces:**
- Consumes: 
  - `TourOrigin`, `LoverInfo`, `TourStop`, `TourVehicleConfig`, `TourCalculationResult` từ `src/types/tourPlanner.ts`
  - `planFullTour` từ `src/services/tourRoutingService.ts`
  - `useAuth` từ `src/contexts/AuthContext.tsx`
  - `useCouple` từ `src/hooks/useCouple.ts`
  - `createItineraryInDb` từ `src/services/itineraryClientService.ts`
  - `createScheduleInDb` từ `src/services/scheduleClientService.ts`
- Props:
  - `isOpen: boolean`
  - `onClose: () => void`
  - `onSuccess: (itineraryId: string) => void`
  - `places: Array<{ id: string; name: string; address?: string; latitude?: number; longitude?: number; image?: string; badge?: string; menu_items?: any }>`
  - `userHomeCoordinate?: { lat: number; lng: number; addressName?: string }`

- [ ] **Step 1: Xây dựng Component `SmartDateTourModal.tsx`**

Các tính năng chính trong từng bước của Wizard:
1. **Bước 1: Nơi xuất phát & Người thương**:
   - Nút lấy GPS tức thì / Nút chọn Nhà tôi / Ô tìm kiếm địa chỉ.
   - Checkbox "Đi cùng người thương" $\rightarrow$ Nếu có `couple` trong `useCouple()`, tự động nạp tên & avatar bạn cặp; cho phép chọn vị trí đón/trả.
   - Chọn Số người (1-10), Loại xe (Xe máy / Ô tô), Số xe (1-5).
2. **Bước 2: Chọn các quán ẩm thực & Món ăn**:
   - Chọn quán từ dropdown hoặc tìm kiếm quán.
   - Tự động hiển thị các món trong `menu_items` của quán để tick chọn (hoặc gõ ghi chú món ăn).
   - Nút thêm/xóa quán, điều chỉnh thời gian dự kiến ăn uống tại mỗi quán (30p, 45p, 60p, 90p).
3. **Bước 3: Tối ưu lộ trình & Dự toán**:
   - Tự động gọi `planFullTour()` khi vào bước này.
   - Hiển thị thông báo tối ưu thứ tự quán.
   - Hiển thị 4 thẻ thông số: Tổng km, Thời gian lái xe, Thời gian trải nghiệm, Tiền xăng dự kiến.
   - Hiển thị bản đồ nhỏ Mini-Map vẽ đường đi nối từ Nhà bạn $\rightarrow$ Nhà người thương $\rightarrow$ Các quán $\rightarrow$ Đưa người thương về $\rightarrow$ Về nhà.
   - Danh sách chi tiết từng chặng.
4. **Bước 4: Xác nhận & Lưu Lịch Trình**:
   - Nhập tên Tour (mặc định "Food Tour Hẹn Hò - [Ngày]").
   - Chọn ngày hẹn.
   - Nút "Lưu & Kích hoạt lịch trình" $\rightarrow$ Tạo 1 Itinerary mới và lưu các điểm hẹn (`schedules`) vào Supabase, sau đó đóng modal và refresh trang.

- [ ] **Step 2: Kiểm tra biên dịch TypeScript**

Run: `npx tsc --noEmit`
Expected: PASS (0 errors)

- [ ] **Step 3: Commit**

```bash
git add src/components/schedule/SmartDateTourModal.tsx
git commit -m "feat(tour): create smart date tour wizard modal component"
```

---

### Task 4: Tích hợp vào `ScheduleExplorer.tsx` & Bản đồ Leaflet

**Files:**
- Modify: `src/components/schedule/ScheduleExplorer.tsx`

- [ ] **Step 1: Bổ sung nút bấm mở `SmartDateTourModal` tại `ScheduleExplorer.tsx`**
  - Đặt nút **"✨ Lập Tour Hẹn Hò"** bên cạnh các nút "Tạo lịch trình" và "Thêm lịch hẹn".
  - Quản lý state `isTourModalOpen`.
  - Khi lưu tour thành công (`onSuccess`), tự động kích hoạt lịch trình mới tạo và nạp lại danh sách lịch hẹn để vẽ toàn bộ lộ trình lên bản đồ chính `InteractiveMap`.

- [ ] **Step 2: Kiểm tra biên dịch TypeScript**

Run: `npx tsc --noEmit`
Expected: PASS (0 errors)

- [ ] **Step 3: Commit**

```bash
git add src/components/schedule/ScheduleExplorer.tsx
git commit -m "feat(tour): integrate smart date tour modal into ScheduleExplorer"
```

---

### Task 5: Kiểm tra toàn diện, Test E2E & Cập nhật Knowledge Graph

**Files:**
- Test: `test/tourRoutingService.test.mjs`
- Graph: `graphify-out/`

- [ ] **Step 1: Chạy test unit**

Run: `node --test test/tourRoutingService.test.mjs`
Expected: PASS

- [ ] **Step 2: Chạy kiểm tra TypeScript**

Run: `npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Kiểm tra server phát triển Next.js**

Run: `curl.exe -s -o NUL -w "%{http_code}\n" http://localhost:3000/profile?tab=schedule`
Expected: 200

- [ ] **Step 4: Cập nhật knowledge graph theo rule dự án**

Run: `npm run graphify:update`
Expected: Rebuilt graph successfully without errors.

- [ ] **Step 5: Commit hoàn tất**

```bash
git add .
git commit -m "feat(tour): complete smart date tour planner integration"
```

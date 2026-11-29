# Smart Date Tour & Route Planner - Design Specification

**Tài liệu thiết kế tính năng: Lập Lịch Trình Hẹn Hò & Food Tour Thông Minh (Smart Date Tour & Route Optimizer)**  
*Ngày tạo: 2026-11-29*  
*Cập nhật: 2026-11-29 (Bổ sung tính năng Tự động đề xuất lịch trình theo Ngân sách - Smart Budget Tour Suggester)*  
*Trạng thái: Đã phê duyệt ý tưởng, chuẩn bị triển khai*

---

## 1. Mục tiêu & Bối cảnh

### 1.1. Bối cảnh
Người dùng ứng dụng ẩm thực HYUN có nhu cầu lên kế hoạch cho một buổi hẹn hò ẩm thực (Food Tour Date) cùng người thương hoặc bạn bè. Việc tự lên danh sách quán, ước tính thứ tự đi sao cho không bị vòng vèo, tính toán quãng đường đón/trả người thương, và cân đối chi tiêu phù hợp với túi tiền (Budget) thường tốn nhiều thời gian và khó khăn khi phải tự chọn từng quán một.

### 1.2. Mục tiêu tính năng
Xây dựng công cụ **"Lập Tour Hẹn Hò / Food Tour Thông Minh"** tích hợp trực tiếp dưới dạng Multi-step Wizard Modal ngay trên trang Lịch trình ẩm thực (`ScheduleExplorer`), với các chức năng chính:
1. Nhập liệu từng bước có cấu trúc:
   - Điểm xuất phát (GPS / Địa chỉ nhà / Tùy chọn).
   - Tùy chọn đi cùng người thương (Tự động nhận diện từ hệ thống Couple hoặc nhập địa chỉ nhà người thương).
   - **Tự động đề xuất quán ăn phù hợp với Ngân sách (Budget)**: Nhập ngân sách cho cả chuyến đi và chọn phong cách hẹn hò (Ăn chính + Cà phê, Ăn vặt dạo phố, Sang trọng lãng mạn) $\rightarrow$ Hệ thống tự động chọn 2 - 3 quán tối ưu chi phí & vị trí.
   - Số người tham gia, loại phương tiện (Xe máy / Ô tô), số lượng xe.
2. Thuật toán tự động tìm lộ trình ngắn nhất (TSP - Traveling Salesperson Problem + OpenStreetMap OSRM Routing).
3. Lộ trình khép kín chu đáo: `Xuất phát` $\rightarrow$ `Đón người thương` $\rightarrow$ `Các quán ăn theo thứ tự tối ưu` $\rightarrow$ `Chở người thương về nhà` $\rightarrow$ `Quay về nhà mình`.
4. Tính toán toàn diện:
   - Tổng quãng đường (km) và thời gian di chuyển thực tế.
   - Ước tính chi phí nhiên liệu / tiền xăng dựa trên loại xe, số xe và định mức tiêu hao.
   - Ước tính chi phí ăn uống và tổng chi tiêu so với ngân sách ban đầu.
5. Trực quan hóa bản đồ: Vẽ đường đi uốn lượn chính xác theo đường phố trên Leaflet.
6. Lưu trữ tự động: Cho phép lưu toàn bộ kế hoạch vào cơ sở dữ liệu Supabase dưới dạng một Lịch trình (`Itineraries`) kèm các điểm hẹn (`Schedules`) để hiển thị trên Timeline.

---

## 2. Kiến trúc & Các thành phần hệ thống

### 2.1. Cấu trúc dữ liệu (`src/types/tourPlanner.ts`)
```ts
export type VehicleType = "motorbike" | "car"

export type DateTourVibe = "classic_combo" | "street_food" | "romantic_luxury"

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
  priceRange?: string
  estimatedCostPerPerson?: number
  selectedDishes: string[]
  customNotes?: string
  estimatedTimeMinutes: number
}

export interface TourVehicleConfig {
  vehicleType: VehicleType
  vehicleCount: number
  passengerCount: number
  fuelConsumptionPer100km: number // Xe máy: 2.2L/100km, Ô tô: 8.0L/100km
  fuelPricePerLiter: number       // Mặc định 23,000 VNĐ
}

export interface TourBudgetConfig {
  totalBudget: number             // Ví dụ: 500,000 VNĐ
  vibe: DateTourVibe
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
  estimatedFoodCost: number
  estimatedFuelCost: number
  totalEstimatedCost: number
  fullRoutePolyline: Array<[number, number]>
}
```

### 2.2. Thuật toán tối ưu quãng đường & Routing Engine (`src/services/tourRoutingService.ts`)
- **Giải thuật sắp xếp quán (Traveling Salesperson Problem)**:
  - Cho tập $N$ quán ăn ($1 \le N \le 6$).
  - Thuật toán vét cạn hoán vị (Brute-force Permutations với $N \le 6$) tính toán tổng khoảng cách thực tế giữa các chặng để chọn ra thứ tự ghé thăm có tổng quãng đường nhỏ nhất.
- **Tích hợp OSRM Routing Engine**:
  - Endpoint: `https://router.project-osrm.org/route/v1/driving/{lng1},{lat1};{lng2},{lat2}?overview=full&geometries=geojson`
  - Cơ chế Fallback Haversine $\times 1.35$ khi ngoại tuyến hoặc timeout.

### 2.3. Thuật toán đề xuất theo ngân sách (`src/services/tourBudgetSuggester.ts`)
- **Phân tích giá trung bình từ `price_range`**:
  - Chuỗi dạng `"40.000₫ - 85.000₫"` $\rightarrow$ Trích xuất số min và max, tính giá trung bình mỗi người: $\text{Avg} = \frac{40000 + 85000}{2} = 62.500đ$.
- **Ước lượng tiền xăng sơ bộ**:
  - Dự tính khoảng $15 - 25$ km di chuyển nội thành $\rightarrow$ Tiền xăng dự phòng $\approx 15.000 - 25.000đ$.
- **Lọc quán theo vị trí gần điểm đón**:
  - Tính khoảng cách Haversine từ điểm đón người thương (hoặc điểm xuất phát) tới các quán.
  - Ưu tiên các quán trong bán kính $\le 8$ km để không phải di chuyển quá xa.
- **Phối hợp theo phong cách (Vibe Matching)**:
  - `classic_combo`: Chọn 1 quán ăn chính (Cơm, bún, mì, lẩu, món Việt) + 1 quán tráng miệng/cà phê chill.
  - `street_food`: Chọn 2 - 3 quán ăn vặt, trà sữa đường phố có chi phí vừa phải.
  - `romantic_luxury`: Chọn 1 quán không gian đẹp/steak/món Âu có giá cao hơn trong ngân sách.
- **Reroll / Shuffle**:
  - Xáo trộn danh sách ứng viên đạt chuẩn để mỗi lần bấm nút người dùng nhận được một gợi ý tour mới mẻ.

---

## 3. Giao diện người dùng (UI/UX)

### 3.1. Bước 2: Bảng Điều Khiển Tự Động Đề Xuất Theo Ngân Sách
- Đặt ngay trên cùng của Bước 2 trong `SmartDateTourModal.tsx`:
  - Ô nhập **Tổng ngân sách** kèm các chip chọn nhanh: `200k`, `350k`, `500k`, `800k`, `1.5tr`.
  - Bộ chọn phong cách (Pills):
    - `🍽️ Bữa chính + ☕ Cà phê chill`
    - `🍡 Ăn vặt & Trà sữa dạo phố`
    - `🥩 Sang trọng & Lãng mạn`
  - Nút bấm chính: **"✨ Tự động gợi ý tour theo ngân sách"**.
  - Khi đã có danh sách quán:
    - Hiển thị thanh tiến trình ngân sách: *Dự kiến: 380.000đ / Ngân sách: 500.000đ (Dư 120.000đ)*.
    - Nút **"🎲 Đổi gợi ý khác (Shuffle)"** để người dùng thử các tổ hợp quán khác.

---

## 4. Kế hoạch Kiểm thử & Xác minh
1. **Unit Test**: Test parser `parsePriceRange` và thuật toán `suggestTourByBudget` đảm bảo tổng chi phí không vượt quá ngân sách.
2. **Type Check**: `npx tsc --noEmit` đạt 0 lỗi.
3. **E2E Test**: Test thao tác bấm gợi ý, đổi gợi ý và chuyển sang Bước 3, 4 trên trình duyệt.

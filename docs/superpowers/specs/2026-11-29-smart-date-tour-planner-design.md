# Smart Date Tour & Route Planner - Design Specification

**Tài liệu thiết kế tính năng: Lập Lịch Trình Hẹn Hò & Food Tour Thông Minh (Smart Date Tour & Route Optimizer)**  
*Ngày tạo: 2026-11-29*  
*Trạng thái: Đã phê duyệt ý tưởng, chuẩn bị lập kế hoạch triển khai*

---

## 1. Mục tiêu & Bối cảnh

### 1.1. Bối cảnh
Người dùng ứng dụng ẩm thực HYUN có nhu cầu lên kế hoạch cho một buổi hẹn hò ẩm thực (Food Tour Date) cùng người thương hoặc bạn bè. Việc tự lên danh sách quán, ước tính thứ tự đi sao cho không bị vòng vèo, tính toán quãng đường đón/trả người thương, và ước tính chi phí xăng xe thường tốn thời gian và thiếu trực quan.

### 1.2. Mục tiêu tính năng
Xây dựng công cụ **"Lập Tour Hẹn Hò / Food Tour Thông Minh"** tích hợp trực tiếp dưới dạng Multi-step Wizard Modal ngay trên trang Lịch trình ẩm thực (`ScheduleExplorer`), với các chức năng chính:
1. Nhập liệu từng bước có cấu trúc:
   - Điểm xuất phát (GPS / Địa chỉ nhà / Tùy chọn).
   - Tùy chọn đi cùng người thương (Tự động nhận diện từ hệ thống Couple hoặc nhập địa chỉ nhà người thương).
   - Danh sách các điểm đến ẩm thực và món ăn muốn thưởng thức tại mỗi điểm.
   - Số người tham gia, loại phương tiện (Xe máy / Ô tô), số lượng xe.
2. Thuật toán tự động tìm lộ trình ngắn nhất (TSP - Traveling Salesperson Problem + OpenStreetMap OSRM Routing).
3. Lộ trình khép kín chu đáo: `Xuất phát` $\rightarrow$ `Đón người thương` $\rightarrow$ `Các quán ăn theo thứ tự tối ưu` $\rightarrow$ `Chở người thương về nhà` $\rightarrow$ `Quay về nhà mình`.
4. Tính toán toàn diện:
   - Tổng quãng đường (km) và thời gian di chuyển thực tế.
   - Ước tính chi phí nhiên liệu / tiền xăng dựa trên loại xe, số xe và định mức tiêu hao.
5. Trực quan hóa bản đồ: Vẽ đường đi uốn lượn chính xác theo đường phố trên Leaflet.
6. Lưu trữ tự động: Cho phép lưu toàn bộ kế hoạch vào cơ sở dữ liệu Supabase dưới dạng một Lịch trình (`Itineraries`) kèm các điểm hẹn (`Schedules`) để hiển thị trên Timeline.

---

## 2. Kiến trúc & Các thành phần hệ thống

### 2.1. Cấu trúc dữ liệu (`src/types/tourPlanner.ts`)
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
  pickupCoordinate?: { lat: number; lng: number }
  pickupAddress?: string
  dropoffCoordinate?: { lat: number; lng: number }
  dropoffAddress?: string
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
  fuelConsumptionPer100km: number // Xe máy: 2.2L/100km, Ô tô: 8.0L/100km
  fuelPricePerLiter: number       // Mặc định 23,000 VNĐ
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

### 2.2. Thuật toán tối ưu quãng đường & Routing Engine (`src/services/tourRoutingService.ts`)
- **Giải thuật sắp xếp quán (Traveling Salesperson Problem)**:
  - Cho tập $N$ quán ăn ($1 \le N \le 6$).
  - Điểm neo cố định:
    - Điểm bắt đầu tour ẩm thực: Điểm đón người thương (hoặc điểm xuất phát nếu đi một mình).
    - Điểm kết thúc tour ẩm thực: Điểm trả người thương (hoặc điểm về nếu đi một mình).
  - Thuật toán vét cạn hoán vị (Brute-force Permutations với $N \le 6$, tối đa $6! = 720$ hoán vị, chạy $< 2$ms) tính toán tổng khoảng cách thực tế giữa các chặng để chọn ra thứ tự ghé thăm có tổng quãng đường nhỏ nhất.
- **Tích hợp OSRM Routing Engine**:
  - Endpoint: `https://router.project-osrm.org/route/v1/driving/{lng1},{lat1};{lng2},{lat2}?overview=full&geometries=geojson`
  - Trả về geometry GeoJSON dạng đường cong chuẩn theo bản đồ giao thông đường bộ và thời gian lái xe thực tế.
  - **Cơ chế Fallback (Ngoại tuyến/Lỗi mạng)**: Sử dụng công thức Haversine nhân với hệ số định tuyến nội đô $1.35\times$ và tốc độ trung bình 28 km/h để tính toán dự phòng không làm gián đoạn UI.
- **Tính toán tiền xăng ước tính**:
  $$\text{Chi phí (VNĐ)} = \left(\frac{\text{Tổng km}}{100}\right) \times \text{Định mức (L/100km)} \times \text{Giá xăng (VNĐ/L)} \times \text{Số xe}$$

---

## 3. Giao diện người dùng (UI/UX)

### 3.1. Nút khởi động tại `ScheduleExplorer.tsx`
- Đặt nút **"✨ Lập Tour Hẹn Hò / Food Tour Thông Minh"** với phong cách Neo-Brutalist nổi bật cạnh nút "Thêm lịch hẹn" và "Tạo lịch trình".

### 3.2. Modal Wizard 4 Bước (`src/components/schedule/SmartDateTourModal.tsx`)
- **Bước 1: Điểm Khởi Hành & Bạn Đồng Hành**:
  - Chọn vị trí của bạn: Vị trí GPS hiện tại (có nút định vị lại), Địa chỉ nhà đã lưu, hoặc gõ tìm kiếm địa chỉ.
  - Tích chọn checkbox: *"Đi cùng người thương ❤️"*:
    - Nếu đã kết đôi qua tính năng Couple: Tự động hiển thị tên + avatar người thương, đề xuất vị trí đón (có thể điều chỉnh).
    - Điểm trả người thương: Mặc định đưa về điểm đón (nhà người thương).
  - Chọn số người (mặc định 2), loại phương tiện (Xe máy / Ô tô), số lượng xe (mặc định 1).
- **Bước 2: Chọn Điểm Dừng Ẩm Thực & Món Ăn**:
  - Chọn từ danh sách quán ẩm thực gợi ý hoặc ô tìm kiếm nhanh.
  - Với mỗi quán được thêm:
    - Hiển thị danh sách các món ăn đặc sắc (`menu_items`) để người dùng tick chọn (ví dụ: Phở bò tái lăn, Trà đào cam sả...).
    - Ô ghi chú thêm các món ngoài menu hoặc yêu cầu chỗ ngồi.
- **Bước 3: Tối Ưu Lộ Trình & Dự Toán Chi Phí**:
  - Hệ thống tự động tính toán và hiển thị:
    - Huy hiệu thành tích: *"Đã tối ưu thứ tự ghé quán giúp tiết kiệm X km di chuyển!"*
    - Thẻ thống kê: **Tổng quãng đường (km)** | **Thời gian lái xe** | **Thời gian ăn uống** | **Ước tính tiền xăng (VNĐ)**.
    - Danh sách chặng chi tiết từng bước:
      1. `Xuất phát`: Từ nhà bạn $\rightarrow$ Nhà người thương (km, phút)
      2. `Đến quán 1`: ...
      3. `Đến quán 2`: ...
      4. `Đưa người thương về nhà`: ...
      5. `Quay về nhà bạn`: ...
    - Bản đồ thu nhỏ tương tác hiển thị polyline tuyến đường nối các trạm kèm marker đánh số thứ tự (1, 2, 3...) và marker trái tim cho nhà người thương.
- **Bước 4: Hoàn Tất & Lưu Lịch Trình**:
  - Nhập tên Lịch trình (mặc định tự tạo: *"Food Tour Hẹn Hò - [Ngày]"*).
  - Chọn ngày hẹn.
  - Nút **"Lưu & Kích hoạt lịch trình"**: Tạo một Itinerary mới và tạo các bản ghi `schedules` tương ứng cho từng quán vào cơ sở dữ liệu Supabase.

---

## 4. Xử lý lỗi & Tối ưu hiệu năng
1. **Quán thiếu tọa độ**: Kiểm tra tọa độ hợp lệ trước khi đưa vào thuật toán; nếu thiếu tọa độ, lấy tọa độ trung tâm quận/thành phố của quán.
2. **OSRM Rate-limit / Offline**: Thư viện `tourRoutingService.ts` tự động phát hiện lỗi mạng/timeout (sau 3.5s) và kích hoạt chế độ Fallback Haversine tức thì, đảm bảo trải nghiệm không bao giờ bị đơ.
3. **Responsive**: Thiết kế tương thích hoàn toàn trên mobile (PWA) với nút bấm to, thanh tiến trình step-by-step dễ chạm vuốt.

---

## 5. Kế hoạch Kiểm thử & Xác minh
1. **Kiểm thử logic**:
   - Test thuật toán TSP với 1, 2, 3, 5 quán ăn để đảm bảo luôn chọn thứ tự có tổng quãng đường ngắn nhất.
   - Test công thức tính tiền xăng với cả 2 loại phương tiện (Xe máy & Ô tô) và số lượng xe thay đổi.
2. **Kiểm thử tích hợp**:
   - Kiểm thử luồng đi cùng người thương (khi có và không có tài khoản ghép đôi).
   - Kiểm thử lưu lịch trình vào Supabase và kiểm tra dữ liệu hiển thị trên `ScheduleExplorer` Timeline.
3. **Kiểm thử type & biên dịch**:
   - `npx tsc --noEmit` không có lỗi.
   - `npm run graphify:update` cập nhật thành công.

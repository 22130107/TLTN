# Đặc Tả Thiết Kế: Mở Rộng Cơ Sở Dữ Liệu Các Tổ Hợp Giải Trí, Rạp Chiếu Phim & Workshop Hẹn Hò

## 1. Tổng Quan & Mục Tiêu (Overview & Goals)
- **Bối cảnh:** Hiện tại ứng dụng HYUN (Minkura) tập trung chủ yếu vào các địa điểm ẩm thực (quán ăn, cà phê, nhà hàng, ẩm thực đường phố). Nhu cầu hẹn hò thực tế của các cặp đôi luôn kết hợp giữa *Ăn uống* và *Giải trí / Trải nghiệm*.
- **Mục tiêu:**
  - Bổ sung 3 nhóm danh mục giải trí mới vào cơ sở dữ liệu Supabase:
    1. **Rạp chiếu phim** (`rap-phim`): Các cụm rạp phim lớn (CGV, Lotte, Galaxy, BHD, Beta, Dcine...) với các phòng chiếu tiêu chuẩn, IMAX, giường nằm và phòng đôi Sweetbox.
    2. **Tổ hợp giải trí** (`to-hop-giai-tri`): Khu vui chơi, Bowling, Bắn cung, Arcade, Board game cafe, Bida, Escape room.
    3. **Workshop & Sáng tạo** (`workshop`): Các địa điểm trải nghiệm thủ công nghệ thuật (Làm gốm, Vẽ tranh canvas, Làm nến thơm, Làm đồ da, Nước hoa thủ công).
  - Viết kịch bản tự động cào dữ liệu từ OpenStreetMap (qua Overpass API) tại các thành phố lớn (TP.HCM, Hà Nội, Đà Nẵng).
  - Tự động chuẩn hóa và làm giàu dữ liệu (Data Enrichment): gán ảnh đại diện chất lượng cao theo từng thương hiệu/chủ đề, bảng giá vé/dịch vụ tham khảo (`menu_items`) và các tiện ích đặc trưng (`amenities`).
  - Đảm bảo an toàn cơ sở dữ liệu: Nạp dữ liệu qua phương thức `upsert` trên bảng `places`, không làm mất hoặc gián đoạn 1.000+ địa điểm ẩm thực hiện có.
  - Cập nhật bộ lọc giao diện tại `ExploreSidebar.tsx` và trang Khám phá để người dùng có thể lọc nhanh theo loại hình giải trí mới.

---

## 2. Thiết Kế Cơ Sở Dữ Liệu (Database Design)

### 2.1 Bảng `categories`
Thêm 3 bản ghi mới vào bảng `public.categories` trên Supabase:

| id | name | icon | description | display_order |
| :--- | :--- | :--- | :--- | :--- |
| `rap-phim` | Rạp chiếu phim | 🎬 | Cụm rạp hiện đại, phòng chiếu IMAX, giường nằm và phòng đôi lãng mạn | 6 |
| `to-hop-giai-tri` | Tổ hợp giải trí | 🎳 | Bowling, bắn cung, board game, arcade, bida và khu phức hợp vui chơi | 7 |
| `workshop` | Workshop & Sáng tạo | 🎨 | Làm gốm, vẽ tranh canvas, làm nến thơm, làm đồ da, nước hoa handmade | 8 |

### 2.2 Quy ước Dữ liệu Địa điểm Giải trí trong Bảng `places`
Cấu trúc các trường trong bảng `public.places` được ánh xạ linh hoạt cho địa điểm giải trí:
- `id`: Định danh duy nhất theo cú pháp kebab-case (ví dụ: `cgv-vincom-dong-khoi`, `dream-games-bowling-tan-phu`, `spin-gogh-pottery-workshop`).
- `name`: Tên chính thức của rạp phim / khu giải trí / tiệm workshop.
- `category_id`: Khóa ngoại trỏ đến `rap-phim`, `to-hop-giai-tri`, hoặc `workshop`.
- `badge` & `badge_color`:
  - Rạp phim: Badge `"Rạp chiếu phim"`, màu `bg-[#E11D48]`.
  - Tổ hợp giải trí: Badge `"Bowling & Games"` hoặc `"Board Game & Cafe"`, màu `bg-[#7C3AED]`.
  - Workshop: Badge `"Workshop nghệ thuật"`, màu `bg-[#0D9488]`.
- `price_range`: Mức giá vé hoặc gói dịch vụ:
  - Rạp phim: `80.000đ - 220.000đ`
  - Tổ hợp: `50.000đ - 180.000đ`
  - Workshop: `250.000đ - 650.000đ`
- `hours`: Khung giờ mở cửa (thường từ `09:00 - 23:30`).
- `amenities` (JSONB):
  - Rạp phim: `[{"icon": "🍿", "label": "Bắp nước & Combo"}, {"icon": "🛋️", "label": "Ghế đôi Sweetbox"}, {"icon": "🅿️", "label": "Chỗ gửi xe rộng rãi"}, {"icon": "📶", "label": "Wi-Fi miễn phí"}]`
  - Tổ hợp: `[{"icon": "🎳", "label": "Đầy đủ thiết bị & giày"}, {"icon": "🎯", "label": "Khu trò chơi đa dạng"}, {"icon": "🍹", "label": "Quầy đồ uống & Snack"}]`
  - Workshop: `[{"icon": "🎨", "label": "Bao trọn nguyên vật liệu"}, {"icon": "👩‍🏫", "label": "Hướng dẫn viên tận tình"}, {"icon": "🎁", "label": "Được mang tác phẩm về"}]`
- `menu_items` (JSONB): Thay thế cho món ăn, trường này lưu danh sách các gói vé hoặc gói dịch vụ nổi bật kèm giá và mô tả:
  - Rạp phim: *Vé 2D Ghế Tiêu Chuẩn*, *Vé 2D Ghế Đôi Sweetbox*, *Combo 1 Bắp Lớn + 2 Nước Ngọt*...
  - Tổ hợp giải trí: *Vé chơi Bowling 1 Game (kèm thuê giày)*, *Gói chơi Board Game không giới hạn giờ*, *Combo bắn cung 30 phút*...
  - Workshop: *Trải nghiệm chuốt gốm thủ công (kèm nung men)*, *Vẽ tranh Canvas tự do (size 30x40cm)*, *Workshop làm nến thơm tinh dầu thiên nhiên*...

---

## 3. Kịch Bản Cào & Làm Giàu Dữ Liệu (Scraping Pipeline)

### 3.1 Script thực thi: `scripts/fetch_and_seed_entertainment.js`
Script chạy trên môi trường Node.js kết hợp `@supabase/supabase-js`:
1. **Bước 1: Khởi tạo danh mục:** Thực hiện lệnh `INSERT INTO categories ... ON CONFLICT (id) DO UPDATE` để tạo sẵn 3 nhóm danh mục mới.
2. **Bước 2: Quét Overpass API (OpenStreetMap):**
   - Sử dụng endpoint Overpass (`https://overpass-api.de/api/interpreter` hoặc `https://overpass.kumi.systems/api/interpreter`).
   - Bounding boxes các khu vực chính:
     - TP. Hồ Chí Minh: Bbox `10.65,106.55,10.90,106.85`
     - Hà Nội: Bbox `20.95,105.70,21.15,105.95`
     - Đà Nẵng: Bbox `15.95,108.15,16.15,108.30`
   - Bộ lọc thẻ OSM:
     - Rạp phim: `node["amenity"="cinema"]`, `way["amenity"="cinema"]`.
     - Tổ hợp giải trí: `node["leisure"~"bowling_alley|amusement_arcade|escape_game"]`, `node["amenity"="game_centre"]`, `node["sport"="billiards"]`.
     - Workshop & nghệ thuật: `node["craft"~"pottery|artist|candlemaker|leather"]`, `node["amenity"="arts_centre"]`.
3. **Bước 3: Chuẩn hóa & Gán thông tin thương hiệu:**
   - Lọc các tên rạp chiếu phim để nhận diện chuỗi: CGV Cinemas, Lotte Cinema, Galaxy Cinema, BHD Star Cineplex, Beta Cinemas, Cinestar, Dcine.
   - Gán ảnh đại diện HD theo từng thương hiệu rạp hoặc chủ đề giải trí / workshop từ bộ sưu tập ảnh chất lượng cao.
   - Tự động gán địa chỉ, quận/huyện, thành phố và tọa độ GPS (`latitude`, `longitude`).
   - Bổ sung danh sách `menu_items` (các gói dịch vụ / vé) và `amenities` đặc trưng.
4. **Bước 4: Nạp vào Supabase (`upsert`):**
   - Đẩy dữ liệu theo từng lô (batch size 20-50 địa điểm) với `upsert({ onConflict: 'id' })`.
   - Báo cáo số lượng địa điểm giải trí đã thêm thành công.

---

## 4. Thiết Kế Giao Diện & Bộ Lọc Khám Phá (UI Integration)

### 4.1 Cập nhật `src/components/places/ExploreSidebar.tsx`
- Bổ sung các tùy chọn trong mục "Loại hình":
  ```tsx
  [
    { id: "quan-an", label: "Quán ăn" },
    { id: "ca-phe", label: "Cà phê" },
    { id: "nha-hang", label: "Nhà hàng" },
    { id: "via-he", label: "Quán vỉa hè" },
    { id: "rap-phim", label: "Rạp chiếu phim 🎬" },
    { id: "to-hop-giai-tri", label: "Tổ hợp giải trí 🎳" },
    { id: "workshop", label: "Workshop & Sáng tạo 🎨" },
    { id: "khac", label: "Khác" },
  ]
  ```
- Khi người dùng chọn một hoặc nhiều danh mục giải trí, hệ thống sẽ lọc ngay lập tức danh sách thẻ và ghim trên bản đồ tương tác Leaflet.

### 4.2 Trang danh sách & Chi tiết địa điểm
- Thẻ địa điểm (`ExploreCard` / `PlaceCard`): Hiển thị badge màu tương ứng (`Rạp chiếu phim`, `Bowling & Games`, `Workshop nghệ thuật`) giúp phân biệt rõ ràng với quán ăn.
- Trang chi tiết `places/[id]`:
  - Khung "Thực đơn & Bảng giá" tự động đổi tiêu đề hoặc hiển thị trực quan các gói vé / trải nghiệm.
  - Hỗ trợ thêm địa điểm giải trí vào Lịch trình (Schedule) hoặc Food Tour của cặp đôi.

---

## 5. Kế Hoạch Kiểm Thử & Xác Nhận (Testing & Verification)
1. **Kiểm tra nạp Database:**
   - Chạy script cào và kiểm tra bảng `categories` và bảng `places` trên Supabase có đầy đủ các bản ghi mới.
   - Xác nhận số lượng quán ăn cũ không bị suy giảm hay mất mát.
2. **Kiểm tra Bộ lọc & Bản đồ:**
   - Truy cập trang `/places`, tích chọn bộ lọc "Rạp chiếu phim" và "Tổ hợp giải trí".
   - Xác nhận các ghim rạp phim và khu vui chơi hiển thị đúng vị trí GPS trên bản đồ Leaflet.
3. **Kiểm tra Trang Chi tiết:**
   - Mở thử 1 rạp phim và 1 workshop để xác nhận ảnh hiển thị đẹp mắt, thông tin giờ mở cửa, bảng giá vé và tiện ích chính xác.
4. **Kiểm tra Build Next.js:** Chạy `npm run build` để đảm bảo hệ thống không có lỗi TypeScript nào.

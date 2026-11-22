# Kế Hoạch Triển Khai: Bổ Sung Các Tổ Hợp Giải Trí, Rạp Phim & Workshop Vào DB

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mở rộng hệ sinh thái HYUN bằng cách bổ sung 3 nhóm danh mục giải trí mới (`rap-phim`, `to-hop-giai-tri`, `workshop`) vào Supabase, viết kịch bản cào & làm giàu dữ liệu từ OpenStreetMap, nạp an toàn vào database và đồng bộ bộ lọc trên giao diện Khám phá.

**Architecture:** Sử dụng Node.js script truy vấn Overpass API (OpenStreetMap) để lấy tọa độ & địa chỉ các tụ điểm giải trí tại TP.HCM, Hà Nội và Đà Nẵng. Áp dụng cơ chế làm giàu dữ liệu (Data Enrichment) gán ảnh thương hiệu HD, bảng giá dịch vụ/vé (`menu_items`) và tiện ích (`amenities`), sau đó `upsert` an toàn vào Supabase `places`. Cập nhật giao diện `ExploreSidebar.tsx` để người dùng lọc được ngay.

**Tech Stack:** Next.js 15, TypeScript, Tailwind CSS, Supabase PostgreSQL (`@supabase/supabase-js`), OpenStreetMap Overpass API, Node.js.

## Global Constraints
- Tuyệt đối không xóa hay ghi đè làm mất 1.000+ địa điểm ẩm thực hiện có trong bảng `places`.
- Mọi thao tác nạp dữ liệu vào Supabase phải dùng `upsert({ onConflict: 'id' })`.
- Đảm bảo toàn bộ dự án biên dịch thành công với `npm run build` không có lỗi TypeScript hay linting.

---

### Task 1: Khởi Tạo 3 Danh Mục Giải Trí Trong Supabase

**Files:**
- Create: `scripts/seed_entertainment_categories.js`
- Test: `node scripts/seed_entertainment_categories.js`

**Interfaces:**
- Consumes: `categories` table in Supabase.
- Produces: 3 records in `categories` (`rap-phim`, `to-hop-giai-tri`, `workshop`).

- [ ] **Step 1: Viết script nạp 3 danh mục giải trí vào Supabase**

Tạo file `scripts/seed_entertainment_categories.js`:
```javascript
const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const path = require("path");

const envPath = path.join(__dirname, "../.env.local");
const envContent = fs.readFileSync(envPath, "utf-8");
const envVars = {};
for (const line of envContent.split("\n")) {
  const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
  if (m) envVars[m[1]] = (m[2] || "").replace(/(^['"]|['"]$)/g, "").trim();
}

const supabase = createClient(
  envVars.NEXT_PUBLIC_SUPABASE_URL,
  envVars.SUPABASE_SERVICE_ROLE_KEY || envVars.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

const CATEGORIES = [
  {
    id: "rap-phim",
    name: "Rạp chiếu phim",
    icon: "🎬",
    description: "Cụm rạp hiện đại, phòng chiếu IMAX, giường nằm và phòng đôi lãng mạn",
    display_order: 6,
  },
  {
    id: "to-hop-giai-tri",
    name: "Tổ hợp giải trí",
    icon: "🎳",
    description: "Bowling, bắn cung, board game, arcade, bida và khu phức hợp vui chơi",
    display_order: 7,
  },
  {
    id: "workshop",
    name: "Workshop & Sáng tạo",
    icon: "🎨",
    description: "Làm gốm, vẽ tranh canvas, làm nến thơm, làm đồ da, nước hoa handmade",
    display_order: 8,
  },
];

async function seedCategories() {
  console.log("Seeding 3 entertainment categories into Supabase...");
  const { data, error } = await supabase
    .from("categories")
    .upsert(CATEGORIES, { onConflict: "id" })
    .select();

  if (error) {
    console.error("❌ Lỗi seed categories:", error.message);
    process.exit(1);
  }
  console.log("✅ Seed categories thành công:", data.map(c => c.name));
}

seedCategories();
```

- [ ] **Step 2: Thực thi script và kiểm tra kết quả**

Chạy: `node scripts/seed_entertainment_categories.js`
Kỳ vọng: In ra `✅ Seed categories thành công: [ 'Rạp chiếu phim', 'Tổ hợp giải trí', 'Workshop & Sáng tạo' ]`.

- [ ] **Step 3: Commit**

```bash
git add scripts/seed_entertainment_categories.js
git commit -m "feat(db): seed entertainment categories into supabase"
```

---

### Task 2: Xây Dựng Kịch Bản Cào & Làm Giàu Dữ Liệu Địa Điểm Giải Trí

**Files:**
- Create: `scripts/fetch_and_seed_entertainment.js`
- Test: `node scripts/fetch_and_seed_entertainment.js`

**Interfaces:**
- Consumes: OpenStreetMap Overpass API (`amenity=cinema`, `leisure=bowling_alley`, `leisure=amusement_arcade`, `amenity=game_centre`, `craft=pottery`, `amenity=arts_centre`).
- Produces: ~30-60 địa điểm giải trí thực tế tại TP.HCM, Hà Nội và Đà Nẵng được nạp vào bảng `places` của Supabase.

- [ ] **Step 1: Viết script `scripts/fetch_and_seed_entertainment.js`**

Kịch bản đầy đủ gồm:
1. Bộ sưu tập ảnh thương hiệu (CGV, Lotte, Galaxy, BHD, Bowling, Workshop gốm, Vẽ tranh) với đường link ảnh HD tối ưu.
2. Bộ mẫu dịch vụ & tiện ích (`amenities` & `menu_items`) chuẩn hóa theo từng thể loại.
3. Hàm query Overpass API quét theo tọa độ các thành phố.
4. Chuẩn hóa tên, slug ID, loại bỏ địa điểm trùng lặp.
5. Batch `upsert` vào bảng `places`.

- [ ] **Step 2: Thực thi script cào và kiểm tra dữ liệu nạp vào DB**

Chạy: `node scripts/fetch_and_seed_entertainment.js`
Kỳ vọng: Báo nạp thành công các địa điểm giải trí thuộc 3 nhóm `rap-phim`, `to-hop-giai-tri`, `workshop`.

- [ ] **Step 3: Viết script xác minh kiểm tra dữ liệu trong DB**

Kiểm tra đếm số lượng địa điểm mới theo từng `category_id` và xác minh tổng số địa điểm quán ăn cũ vẫn nguyên vẹn.

- [ ] **Step 4: Commit**

```bash
git add scripts/fetch_and_seed_entertainment.js
git commit -m "feat(places): add scraper and seeder for entertainment venues"
```

---

### Task 3: Tích Hợp Bộ Lọc Loại Hình Giải Trí Vào Giao Diện Khám Phá

**Files:**
- Modify: `src/components/places/ExploreSidebar.tsx:515-535`
- Test: `npm run build`

**Interfaces:**
- Consumes: `filter.categories` state từ `ExploreSidebarProps`.
- Produces: Checkboxes cho `rap-phim`, `to-hop-giai-tri`, `workshop` trong danh sách "Loại hình".

- [ ] **Step 1: Cập nhật danh sách loại hình trong `ExploreSidebar.tsx`**

Thêm 3 danh mục vào danh sách `items`:
```tsx
{[
  { id: "quan-an", label: "Quán ăn" },
  { id: "ca-phe", label: "Cà phê" },
  { id: "nha-hang", label: "Nhà hàng" },
  { id: "via-he", label: "Quán vỉa hè" },
  { id: "rap-phim", label: "Rạp chiếu phim 🎬" },
  { id: "to-hop-giai-tri", label: "Tổ hợp giải trí 🎳" },
  { id: "workshop", label: "Workshop & Sáng tạo 🎨" },
  { id: "khac", label: "Khác" },
].map((item) => ( ... ))}
```

- [ ] **Step 2: Cập nhật nhãn loại hình hiển thị nếu cần thiết trong thẻ và chi tiết**

Đảm bảo thẻ địa điểm hiển thị badge đẹp mắt với các màu tương ứng khi thuộc danh mục giải trí.

- [ ] **Step 3: Commit**

```bash
git add src/components/places/ExploreSidebar.tsx
git commit -m "feat(ui): add entertainment categories to explore sidebar filter"
```

---

### Task 4: Kiểm Thử Toàn Diện & Cập Nhật Knowledge Graph

**Files:**
- Modify: `graphify-out/`

- [ ] **Step 1: Chạy build toàn dự án**

Run: `npm run build`
Kỳ vọng: Compile thành công 100%, không lỗi TypeScript hay ESLint.

- [ ] **Step 2: Cập nhật Knowledge Graph theo User Rule**

Run: `graphify update .` (hoặc `npm run graphify:update`)
Kỳ vọng: Cập nhật đồ thị tri thức mã nguồn AST.

- [ ] **Step 3: Commit hoàn thành**

```bash
git commit -m "chore: complete entertainment venues integration and update knowledge graph"
```

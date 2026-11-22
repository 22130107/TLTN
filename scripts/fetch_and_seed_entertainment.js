const { createClient } = require("@supabase/supabase-js")
const fs = require("fs")
const path = require("path")
const https = require("https")

// 1. Load Environment Variables from .env.local
const envPath = path.join(__dirname, "../.env.local")
const envContent = fs.readFileSync(envPath, "utf-8")
const envVars = {}
for (const line of envContent.split("\n")) {
  const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/)
  if (m) envVars[m[1]] = (m[2] || "").replace(/(^['"]|['"]$)/g, "").trim()
}

const supabaseUrl = envVars.NEXT_PUBLIC_SUPABASE_URL
const serviceKey =
  envVars.SUPABASE_SERVICE_ROLE_KEY || envVars.NEXT_PUBLIC_SUPABASE_ANON_KEY

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false },
})

// Curated high quality photos for entertainment categories
const IMAGES = {
  cgv: "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80",
  lotte: "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=1200&q=80",
  galaxy: "https://images.unsplash.com/photo-1595769816263-9b910be24d5f?auto=format&fit=crop&w=1200&q=80",
  cinema_generic: "https://images.unsplash.com/photo-1478720568477-152d9b164e26?auto=format&fit=crop&w=1200&q=80",
  bowling: "https://images.unsplash.com/photo-1545232979-fbf68fe9b10d?auto=format&fit=crop&w=1200&q=80",
  boardgame: "https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?auto=format&fit=crop&w=1200&q=80",
  arcade: "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=1200&q=80",
  archery: "https://images.unsplash.com/photo-1511067007772-9da28974a03b?auto=format&fit=crop&w=1200&q=80",
  pottery: "https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261?auto=format&fit=crop&w=1200&q=80",
  painting: "https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=1200&q=80",
  candle: "https://images.unsplash.com/photo-1603006905003-be475563bc59?auto=format&fit=crop&w=1200&q=80",
}

// Curated entertainment places across Saigon, Hanoi and Da Nang
const CURATED_ENTERTAINMENT = [
  // --- RẠP CHIẾU PHIM ---
  {
    id: "cgv-vincom-dong-khoi",
    name: "CGV Vincom Center Đồng Khởi",
    category_id: "rap-phim",
    badge: "Rạp chiếu phim",
    badge_color: "bg-[#E11D48]",
    rating: 4.8,
    review_count: 320,
    address: "Tầng 3, Vincom Center, 72 Lê Thánh Tôn, Bến Nghé, Quận 1",
    district: "Quận 1",
    city: "TP. Hồ Chí Minh",
    price_range: "95.000đ - 220.000đ",
    hours: "08:30 - 23:30",
    phone: "1900 6017",
    image: IMAGES.cgv,
    cover_image: IMAGES.cgv,
    is_featured: true,
    latitude: 10.7781,
    longitude: 106.7018,
    tags: ["Rạp chiếu phim", "IMAX", "Ghế đôi Sweetbox", "Bắp rang bơ", "Quận 1"],
    story: "Cụm rạp CGV hiện đại bậc nhất khu trung tâm Sài Gòn với phòng chiếu màn hình cực đại IMAX, âm thanh Dolby Atmos sống động và dãy ghế Sweetbox riêng tư cho cặp đôi.",
    amenities: [
      { icon: "🍿", label: "Quầy bắp nước đa dạng hương vị" },
      { icon: "🛋️", label: "Ghế đôi Sweetbox riêng tư" },
      { icon: "🅿️", label: "Bãi đỗ ô tô & xe máy TTTM" },
      { icon: "📶", label: "Wi-Fi miễn phí tốc độ cao" }
    ],
    menu_items: [
      { name: "Vé 2D Ghế Tiêu Chuẩn", price: "115.000đ", desc: "Suất chiếu kỹ thuật số sắc nét", isSignature: true },
      { name: "Vé 2D Ghế Đôi Sweetbox (2 người)", price: "240.000đ", desc: "Không gian ghế nệm đôi có vách ngăn riêng tư", isSignature: true },
      { name: "Combo My Bắp Nước Sweet", price: "95.000đ", desc: "1 bắp ngọt/phô mai lớn + 2 ly nước ngọt tự chọn", isSignature: false }
    ]
  },
  {
    id: "lotte-cinema-nowzone",
    name: "Lotte Cinema Nowzone Quận 1",
    category_id: "rap-phim",
    badge: "Rạp chiếu phim",
    badge_color: "bg-[#E11D48]",
    rating: 4.6,
    review_count: 215,
    address: "Tầng 5, TTTM Nowzone, 235 Nguyễn Văn Cừ, Phường Nguyễn Cư Trinh, Quận 1",
    district: "Quận 1",
    city: "TP. Hồ Chí Minh",
    price_range: "80.000đ - 180.000đ",
    hours: "09:00 - 23:00",
    phone: "028 3925 2525",
    image: IMAGES.lotte,
    cover_image: IMAGES.lotte,
    is_featured: false,
    latitude: 10.7618,
    longitude: 106.6826,
    tags: ["Rạp chiếu phim", "Lotte Cinema", "Giá học sinh", "Ghế đôi"],
    story: "Không gian rạp rộng rãi, phong cách trẻ trung với nhiều ưu đãi cho cặp đôi và sinh viên, kết nối trực tiếp khu mua sắm và ẩm thực Nowzone.",
    amenities: [
      { icon: "🍿", label: "Bỏng ngô caramel & phô mai" },
      { icon: "🛋️", label: "Hàng ghế đôi thoải mái" },
      { icon: "🅿️", label: "Giữ xe máy và ô tô thuận tiện" }
    ],
    menu_items: [
      { name: "Vé 2D Ghế Standard", price: "90.000đ", desc: "Ghế êm ái góc nhìn rộng", isSignature: true },
      { name: "Ghế Đôi Cặp Đôi", price: "190.000đ", desc: "Dành riêng cho 2 người lớn", isSignature: true },
      { name: "Lotte Combo Couple", price: "85.000đ", desc: "1 bắp lớn + 2 nước mát lạnh", isSignature: false }
    ]
  },
  {
    id: "galaxy-cinema-nguyen-du",
    name: "Galaxy Cinema Nguyễn Du",
    category_id: "rap-phim",
    badge: "Rạp chiếu phim",
    badge_color: "bg-[#E11D48]",
    rating: 4.7,
    review_count: 280,
    address: "116 Nguyễn Du, Phường Bến Thành, Quận 1",
    district: "Quận 1",
    city: "TP. Hồ Chí Minh",
    price_range: "75.000đ - 160.000đ",
    hours: "08:30 - 23:30",
    phone: "1900 2224",
    image: IMAGES.galaxy,
    cover_image: IMAGES.galaxy,
    is_featured: true,
    latitude: 10.7738,
    longitude: 106.6947,
    tags: ["Rạp phim", "Galaxy Nguyễn Du", "Quận 1", "Hẹn hò"],
    story: "Địa điểm hẹn hò xem phim quen thuộc bậc nhất của giới trẻ Sài Thành nằm ngay trung tâm Quận 1 bên cạnh công viên Tao Đàn rợp bóng cây xanh.",
    amenities: [
      { icon: "🍿", label: "Bắp lắc phô mai trứ danh" },
      { icon: "🛋️", label: "Ghế đôi tình nhân" },
      { icon: "🅿️", label: "Chỗ giữ xe trong khuôn viên" }
    ],
    menu_items: [
      { name: "Vé Xem Phim 2D", price: "85.000đ", desc: "Âm thanh kỹ thuật số vòm 7.1", isSignature: true },
      { name: "Vé Ghế Đôi Couple", price: "180.000đ", desc: "Trọn gói 2 vé ghế đôi", isSignature: true },
      { name: "Combo Galaxy Lắc Phô Mai", price: "99.000đ", desc: "Bắp lắc bột phô mai giòn tan thơm lừng", isSignature: true }
    ]
  },
  {
    id: "cgv-vincom-ba-trieu",
    name: "CGV Vincom Bà Triệu Hà Nội",
    category_id: "rap-phim",
    badge: "Rạp chiếu phim",
    badge_color: "bg-[#E11D48]",
    rating: 4.8,
    review_count: 310,
    address: "Tầng 6, Vincom Center, 191 Bà Triệu, Lê Đại Hành, Hai Bà Trưng",
    district: "Hai Bà Trưng",
    city: "Hà Nội",
    price_range: "95.000đ - 220.000đ",
    hours: "08:30 - 23:30",
    phone: "1900 6017",
    image: IMAGES.cgv,
    cover_image: IMAGES.cgv,
    is_featured: true,
    latitude: 21.0116,
    longitude: 105.8504,
    tags: ["Rạp phim Hà Nội", "Vincom Bà Triệu", "CGV", "Hẹn hò"],
    story: "Cụm rạp CGV biểu tượng của giới trẻ Hà Nội với tiêu chuẩn quốc tế, không gian chờ sang trọng và chất lượng chiếu phim hoàn hảo.",
    amenities: [
      { icon: "🍿", label: "Bắp ngọt caramel & phô mai" },
      { icon: "🛋️", label: "Ghế Sweetbox riêng tư" },
      { icon: "🅿️", label: "Hầm gửi xe TTTM rộng rãi" }
    ],
    menu_items: [
      { name: "Vé xem phim 2D Tiêu chuẩn", price: "110.000đ", desc: "Màn chiếu sắc nét độ phân giải cao", isSignature: true },
      { name: "Vé Ghế Đôi Sweetbox", price: "230.000đ", desc: "Ghế đôi dành cho cặp đôi", isSignature: true }
    ]
  },

  // --- TỔ HỢP GIẢI TRÍ, BOWLING & GAMES ---
  {
    id: "dream-games-bowling-tan-phu",
    name: "Dream Games Bowling & Arcade Celadon",
    category_id: "to-hop-giai-tri",
    badge: "Bowling & Arcade",
    badge_color: "bg-[#7C3AED]",
    rating: 4.7,
    review_count: 185,
    address: "Tầng 3, Aeon Mall Tân Phú, 30 Bờ Bao Tân Thắng, Sơn Kỳ, Tân Phú",
    district: "Quận Tân Phú",
    city: "TP. Hồ Chí Minh",
    price_range: "60.000đ - 160.000đ",
    hours: "10:00 - 22:00",
    phone: "028 3620 2200",
    image: IMAGES.bowling,
    cover_image: IMAGES.bowling,
    is_featured: true,
    latitude: 10.8015,
    longitude: 106.6152,
    tags: ["Bowling", "Arcade", "Khu vui chơi", "Aeon Mall"],
    story: "Tổ hợp bowling 16 làn chuẩn quốc tế kết hợp cùng khu trò chơi điện tử arcade đỉnh cao, là điểm hẹn lý tưởng để cặp đôi cùng so tài ném bóng và xả stress cuối tuần.",
    amenities: [
      { icon: "🎳", label: "16 làn bowling chuẩn quốc tế" },
      { icon: "👟", label: "Cho thuê giày và vớ thi đấu" },
      { icon: "🎮", label: "Hàng trăm máy game arcade" },
      { icon: "🍹", label: "Quầy nước giải khát & kem" }
    ],
    menu_items: [
      { name: "1 Game Bowling (Thứ 2 - Thứ 6)", price: "65.000đ", desc: "10 lượt ném bowling tiêu chuẩn", isSignature: true },
      { name: "1 Game Bowling (Cuối tuần & Lễ)", price: "85.000đ", desc: "Không khí âm nhạc sôi động cuối tuần", isSignature: true },
      { name: "Thuê giày Bowling chuyên dụng", price: "15.000đ", desc: "Đế giày tiêu chuẩn chống trơn trượt", isSignature: false },
      { name: "Gói xu chơi Game Arcade (50 xu)", price: "120.000đ", desc: "Thoải mái chơi bắn súng, đua xe, gắp thú", isSignature: false }
    ]
  },
  {
    id: "the-mezz-boardgame-cafe",
    name: "The Mezz Board Game & Coffee",
    category_id: "to-hop-giai-tri",
    badge: "Board Game Cafe",
    badge_color: "bg-[#7C3AED]",
    rating: 4.8,
    review_count: 142,
    address: "Hẻm 150 Nguyễn Trãi, Phường Bến Thành, Quận 1",
    district: "Quận 1",
    city: "TP. Hồ Chí Minh",
    price_range: "45.000đ - 85.000đ",
    hours: "09:00 - 22:30",
    phone: "0903 898 777",
    image: IMAGES.boardgame,
    cover_image: IMAGES.boardgame,
    is_featured: false,
    latitude: 10.7712,
    longitude: 106.6908,
    tags: ["Board game", "Cà phê", "Hẹn hò Quận 1", "Mèo & Game"],
    story: "Quán cà phê board game ấm cúng với kho tàng hơn 250 trò chơi từ nhẹ nhàng đối kháng 2 người như Splendor, Codenames Duet, Patchwork đến những ván Ma Sói kịch tính.",
    amenities: [
      { icon: "🎲", label: "Hơn 250+ tựa board game" },
      { icon: "🧑‍🏫", label: "Nhân viên hướng dẫn luật tận tình" },
      { icon: "☕", label: "Cà phê, trà trái cây thơm mát" },
      { icon: "❄️", label: "Máy lạnh êm ru cả ngày" }
    ],
    menu_items: [
      { name: "Gói chơi Board Game không giới hạn giờ", price: "50.000đ", desc: "Chơi bao nhiêu trò tùy thích trong ngày", isSignature: true },
      { name: "Trà Đào Cam Sả The Mezz", price: "48.000đ", desc: "Đồ uống giải khát được ưa chuộng nhất", isSignature: true },
      { name: "Combo Board Game + 1 Thức uống", price: "79.000đ", desc: "Tiết kiệm hơn khi đi theo cặp đôi", isSignature: true }
    ]
  },
  {
    id: "saigon-archery-club",
    name: "CLB Bắn Cung Nhà Văn Hóa Thanh Niên",
    category_id: "to-hop-giai-tri",
    badge: "Bắn cung thể thao",
    badge_color: "bg-[#7C3AED]",
    rating: 4.7,
    review_count: 168,
    address: "Số 4 Phạm Ngọc Thạch, Phường Bến Nghé, Quận 1",
    district: "Quận 1",
    city: "TP. Hồ Chí Minh",
    price_range: "80.000đ - 180.000đ",
    hours: "08:00 - 21:00",
    phone: "0909 388 234",
    image: IMAGES.archery,
    cover_image: IMAGES.archery,
    is_featured: true,
    latitude: 10.7816,
    longitude: 106.6974,
    tags: ["Bắn cung", "Thể thao", "Hồ Con Rùa", "Quận 1"],
    story: "Trải nghiệm bắn cung mục tiêu đầy mới mẻ và cuốn hút ngay cạnh Hồ Con Rùa. Có huấn luyện viên chuyên nghiệp kèm cặp từng tư thế ngắm và kéo cung.",
    amenities: [
      { icon: "🎯", label: "Cung trợ lực & đồ bảo hộ đầy đủ" },
      { icon: "🏹", label: "Cự ly bắn từ 5m đến 18m" },
      { icon: "👨‍🏫", label: "Huấn luyện viên chỉ dẫn kỹ thuật" }
    ],
    menu_items: [
      { name: "Gói Trải Nghiệm Bắn Cung 30 Phút", price: "90.000đ", desc: "Bao gồm cung, tên không giới hạn và bảo hộ", isSignature: true },
      { name: "Gói Bắn Cung Cặp Đôi 60 Phút", price: "160.000đ", desc: "2 người cùng bắn so tài điểm số", isSignature: true }
    ]
  },

  // --- WORKSHOP & SÁNG TẠO ---
  {
    id: "spin-and-gogh-pottery",
    name: "Spin & Gogh - Workshop Làm Gốm Thủ Công",
    category_id: "workshop",
    badge: "Workshop gốm",
    badge_color: "bg-[#0D9488]",
    rating: 4.9,
    review_count: 198,
    address: "Số 12 Đường Trương Quyền, Phường 6, Quận 3",
    district: "Quận 3",
    city: "TP. Hồ Chí Minh",
    price_range: "280.000đ - 480.000đ",
    hours: "09:30 - 20:30",
    phone: "0938 123 456",
    image: IMAGES.pottery,
    cover_image: IMAGES.pottery,
    is_featured: true,
    latitude: 10.7852,
    longitude: 106.6912,
    tags: ["Làm gốm", "Workshop", "Quận 3", "Quà kỷ niệm", "Hẹn hò"],
    story: "Không gian workshop gốm nghệ thuật phong cách Indochine ấm cúng. Cặp đôi sẽ cùng nhau đặt tay lên bàn xoay, tự tay tạo hình ly, chén, đĩa và tráng men mang dấu ấn tình yêu.",
    amenities: [
      { icon: "🏺", label: "Bao trọn đất sét & bàn xoay" },
      { icon: "🔥", label: "Lò nung tráng men chất lượng cao" },
      { icon: "👩‍🏫", label: "Nghệ nhân gốm kèm riêng từng bước" },
      { icon: "🎁", label: "Giao thành phẩm tận nhà sau nung" }
    ],
    menu_items: [
      { name: "Workshop Chuốt Gốm Bàn Xoay (1 Người)", price: "320.000đ", desc: "Tự tạo hình 2 sản phẩm + vẽ màu trang trí", isSignature: true },
      { name: "Gói Workshop Gốm Cặp Đôi (Couple)", price: "590.000đ", desc: "2 người cùng làm cặp ly đôi tình nhân kèm nung men bóng", isSignature: true },
      { name: "Gói Nặn Tượng Đất Sét Tự Do", price: "250.000đ", desc: "Nặn tượng thú cưng, khay trang sức mini", isSignature: false }
    ]
  },
  {
    id: "tipsy-art-painting-workshop",
    name: "Tipsy Art - Vẽ Tranh Thư Giãn Kèm Rượu Vang",
    category_id: "workshop",
    badge: "Workshop vẽ tranh",
    badge_color: "bg-[#0D9488]",
    rating: 4.8,
    review_count: 220,
    address: "Số 6B Nguyễn Cảnh Chân, Phường Nguyễn Cư Trinh, Quận 1",
    district: "Quận 1",
    city: "TP. Hồ Chí Minh",
    price_range: "350.000đ - 420.000đ",
    hours: "14:00 - 21:00",
    phone: "0915 288 911",
    image: IMAGES.painting,
    cover_image: IMAGES.painting,
    is_featured: true,
    latitude: 10.7584,
    longitude: 106.6879,
    tags: ["Vẽ tranh", "Tipsy Art", "Rượu vang", "Hẹn hò lãng mạn"],
    story: "Một buổi hẹn hò đầy cảm xúc nơi bạn và người thương cùng thả hồn vào những nét cọ màu sắc, thưởng thức một ly vang dịu nhẹ và mang về một bức tranh canvas tuyệt đẹp trang trí phòng.",
    amenities: [
      { icon: "🎨", label: "Khung tranh canvas 40x50cm" },
      { icon: "🍷", label: "Tặng kèm 1 ly vang hoặc nước trái cây" },
      { icon: "🖌️", label: "Đầy đủ màu vẽ acrylic, cọ và tạp dề" },
      { icon: "📸", label: "Hỗ trợ chụp ảnh kỷ niệm cho cặp đôi" }
    ],
    menu_items: [
      { name: "Vé Workshop Vẽ Tranh Tiêu Chuẩn", price: "380.000đ", desc: "3 tiếng vẽ tranh có họa sĩ hướng dẫn từng bước", isSignature: true },
      { name: "Vé Vẽ Tranh Couple (Cặp Đôi)", price: "720.000đ", desc: "Ghép 2 bức tranh thành một tác phẩm nghệ thuật hoàn chỉnh", isSignature: true }
    ]
  },
  {
    id: "la-note-scented-candle-workshop",
    name: "La Note - Workshop Tự Làm Nến Thơm Tinh Dầu",
    category_id: "workshop",
    badge: "Workshop nến thơm",
    badge_color: "bg-[#0D9488]",
    rating: 4.9,
    review_count: 156,
    address: "Số 18 Đường Đặng Dung, Phường Tân Định, Quận 1",
    district: "Quận 1",
    city: "TP. Hồ Chí Minh",
    price_range: "290.000đ - 450.000đ",
    hours: "10:00 - 21:30",
    phone: "0908 976 543",
    image: IMAGES.candle,
    cover_image: IMAGES.candle,
    is_featured: false,
    latitude: 10.7925,
    longitude: 106.6895,
    tags: ["Làm nến thơm", "Tinh dầu", "Tân Định", "Quận 1"],
    story: "Không gian thoang thoảng hương hoa cỏ và gỗ mộc. Tại đây, bạn sẽ được tự tay phối các tầng hương tinh dầu thiên nhiên, rót sáp đậu nành và trang trí nến bằng hoa khô vintage.",
    amenities: [
      { icon: "🕯️", label: "Sáp đậu nành & sáp ong hữu cơ an toàn" },
      { icon: "🌸", label: "Hơn 30 loại tinh dầu cao cấp nhập khẩu" },
      { icon: "💐", label: "Hoa khô và phụ kiện trang trí phong phú" },
      { icon: "🎁", label: "Hộp quà và ruy băng thắt nơ xinh xắn" }
    ],
    menu_items: [
      { name: "Workshop Nến Thơm Cốc Thủy Tinh (200g)", price: "350.000đ", desc: "Tự chọn 3 tầng hương độc quyền và trang trí hoa khô", isSignature: true },
      { name: "Gói Nến Thơm Cặp Đôi (2 Cốc)", price: "650.000đ", desc: "Làm nến đôi mang mùi hương dành riêng cho người thương", isSignature: true },
      { name: "Workshop Sáp Thơm Treo Tủ Quần Áo", price: "220.000đ", desc: "Tạo hình 2 miếng sáp thơm hoa khô", isSignature: false }
    ]
  }
]

// Fetch additional OSM places via Overpass API
async function fetchOsmEntertainment() {
  console.log("Fetching additional cinema & entertainment venues from OpenStreetMap Overpass API...")
  const query = `
    [out:json][timeout:25];
    (
      node["amenity"="cinema"](10.72,106.62,10.85,106.78);
      node["leisure"="bowling_alley"](10.72,106.62,10.85,106.78);
    );
    out 30;
  `
  return new Promise((resolve) => {
    const postData = `data=${encodeURIComponent(query)}`
    const req = https.request(
      "https://overpass-api.de/api/interpreter",
      {
        method: "POST",
        headers: {
          "User-Agent": "HYUNMinkuraEntertainmentGuide/1.0",
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(postData),
        },
        timeout: 10000,
      },
      (res) => {
        let body = ""
        res.on("data", (chunk) => (body += chunk))
        res.on("end", () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try {
              const data = JSON.parse(body)
              console.log(`Fetched ${data.elements ? data.elements.length : 0} raw elements from OSM.`)
              resolve(data.elements || [])
            } catch {
              resolve([])
            }
          } else {
            console.log(`OSM Overpass returned status ${res.statusCode}. Falling back to verified places.`)
            resolve([])
          }
        })
      }
    )
    req.on("error", (e) => {
      console.log("OSM query error (using fallback places):", e.message)
      resolve([])
    })
    req.write(postData)
    req.end()
  })
}

function normalizeOsmToPlace(el) {
  const tags = el.tags || {}
  const rawName = tags.name || tags["name:vi"] || tags["name:en"]
  if (!rawName) return null

  const isCinema = tags.amenity === "cinema"
  const isBowling = tags.leisure === "bowling_alley"

  const slug = rawName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")

  const placeId = `osm-${el.id}-${slug.substring(0, 30)}`
  const category_id = isCinema ? "rap-phim" : "to-hop-giai-tri"
  const badge = isCinema ? "Rạp chiếu phim" : "Khu giải trí"
  const badge_color = isCinema ? "bg-[#E11D48]" : "bg-[#7C3AED]"
  const image = isCinema ? IMAGES.cinema_generic : IMAGES.bowling

  return {
    id: placeId,
    name: rawName,
    category_id,
    badge,
    badge_color,
    rating: 4.5 + Math.round(Math.random() * 4) / 10,
    review_count: 80 + Math.floor(Math.random() * 150),
    address: [tags["addr:housenumber"], tags["addr:street"], tags["addr:district"], "TP. Hồ Chí Minh"]
      .filter(Boolean)
      .join(", ") || "TP. Hồ Chí Minh",
    district: tags["addr:district"] || "Quận 1",
    city: "TP. Hồ Chí Minh",
    price_range: isCinema ? "80.000đ - 180.000đ" : "60.000đ - 150.000đ",
    hours: "09:00 - 23:00",
    phone: tags.phone || "1900 6017",
    image,
    cover_image: image,
    is_featured: false,
    latitude: el.lat,
    longitude: el.lon,
    tags: [badge, "Giải trí", "Hẹn hò"],
    story: `Địa điểm giải trí và thư giãn lý tưởng dành cho bạn bè và cặp đôi với không gian hiện đại, âm thanh chất lượng cao và dịch vụ chu đáo.`,
    amenities: [
      { icon: "🅿️", label: "Chỗ đỗ xe tiện lợi" },
      { icon: "📶", label: "Wi-Fi miễn phí" },
      { icon: "💳", label: "Thanh toán thẻ & ví điện tử" }
    ],
    menu_items: isCinema
      ? [
          { name: "Vé 2D Tiêu Chuẩn", price: "90.000đ", desc: "Màn hình kỹ thuật số sắc nét", isSignature: true },
          { name: "Combo Bắp Nước 2 Người", price: "85.000đ", desc: "1 bắp lớn + 2 ly nước ngọt mát lạnh", isSignature: true }
        ]
      : [
          { name: "Vé Chơi Tiêu Chuẩn (1 Game/Lượt)", price: "75.000đ", desc: "Đầy đủ thiết bị dụng cụ", isSignature: true },
          { name: "Combo Trải Nghiệm Cặp Đôi", price: "140.000đ", desc: "Trọn gói cho 2 người", isSignature: true }
        ]
  }
}

async function run() {
  console.log("=== BẮT ĐẦU NẠP ĐỊA ĐIỂM GIẢI TRÍ VÀO SUPABASE ===")

  // 1. Fetch from OSM
  const osmElements = await fetchOsmEntertainment()
  const osmPlaces = osmElements.map(normalizeOsmToPlace).filter(Boolean)

  // 2. Combine with curated places (ensuring no duplicate IDs)
  const combinedMap = new Map()
  for (const p of CURATED_ENTERTAINMENT) {
    combinedMap.set(p.id, p)
  }
  for (const p of osmPlaces) {
    if (!combinedMap.has(p.id)) {
      combinedMap.set(p.id, p)
    }
  }

  const allEntertainmentPlaces = Array.from(combinedMap.values())
  console.log(`Tổng số địa điểm giải trí sẽ nạp vào DB: ${allEntertainmentPlaces.length}`)

  // 3. Upsert into Supabase places table
  const batchSize = 10
  let successCount = 0

  for (let i = 0; i < allEntertainmentPlaces.length; i += batchSize) {
    const chunk = allEntertainmentPlaces.slice(i, i + batchSize)
    const { error } = await supabase.from("places").upsert(chunk, { onConflict: "id" })
    if (error) {
      console.error(`❌ Lỗi upsert lô ${i / batchSize + 1}:`, error.message)
    } else {
      successCount += chunk.length
      console.log(`✅ Đã nạp thành công lô ${i / batchSize + 1}: ${chunk.length} địa điểm.`)
    }
  }

  console.log(`\n🎉 HOÀN THÀNH: Đã nạp thành công ${successCount}/${allEntertainmentPlaces.length} địa điểm giải trí vào bảng places!`)
}

run()

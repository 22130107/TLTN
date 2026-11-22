const { createClient } = require("@supabase/supabase-js")
const fs = require("fs")
const path = require("path")

const envPath = path.join(__dirname, "../.env.local")
const envContent = fs.readFileSync(envPath, "utf-8")
const envVars = {}
for (const line of envContent.split("\n")) {
  const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/)
  if (m) envVars[m[1]] = (m[2] || "").replace(/(^['"]|['"]$)/g, "").trim()
}

const supabase = createClient(
  envVars.NEXT_PUBLIC_SUPABASE_URL,
  envVars.SUPABASE_SERVICE_ROLE_KEY || envVars.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false } }
)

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
]

async function seedCategories() {
  console.log("Seeding 3 entertainment categories into Supabase...")
  const { data, error } = await supabase
    .from("categories")
    .upsert(CATEGORIES, { onConflict: "id" })
    .select()

  if (error) {
    console.error("❌ Lỗi seed categories:", error.message)
    process.exit(1)
  }
  console.log("✅ Seed categories thành công:", data.map((c) => c.name))
}

seedCategories()

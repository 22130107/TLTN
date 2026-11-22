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
  envVars.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false } }
)

async function verify() {
  const { data: rapPhim } = await supabase
    .from("places")
    .select("id, name, district")
    .eq("category_id", "rap-phim")
  const { data: toHop } = await supabase
    .from("places")
    .select("id, name, district")
    .eq("category_id", "to-hop-giai-tri")
  const { data: workshop } = await supabase
    .from("places")
    .select("id, name, district")
    .eq("category_id", "workshop")

  console.log("Rạp phim count:", rapPhim ? rapPhim.length : 0)
  console.log("Tổ hợp giải trí count:", toHop ? toHop.length : 0)
  console.log("Workshop count:", workshop ? workshop.length : 0)

  if (rapPhim && rapPhim.length > 0) {
    console.log("Sample rạp phim:", rapPhim.slice(0, 3).map((p) => p.name))
  }
  if (toHop && toHop.length > 0) {
    console.log("Sample tổ hợp:", toHop.slice(0, 3).map((p) => p.name))
  }
  if (workshop && workshop.length > 0) {
    console.log("Sample workshop:", workshop.slice(0, 3).map((p) => p.name))
  }

  const { count } = await supabase
    .from("places")
    .select("*", { count: "exact", head: true })
  console.log("Total places in DB:", count)
}

verify()

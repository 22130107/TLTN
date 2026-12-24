import { createServerClient, isSupabaseConfigured } from "@/lib/supabase/server"
import { readPlacePages } from "./placePages"
import { priceBand } from "./placePrices"
import { FEATURED_PLACES, type FeaturedPlace } from "@/data/featuredPlacesData"
import { EXPLORE_PLACES, type ExplorePlace } from "@/data/explorePlacesData"
import { getPlaceDetail } from "@/utils/placeResolver"
import type {
  PlaceDetailModel,
  MenuItem,
  AmenityItem,
} from "@/types/placeDetail"
import type { Database } from "@/lib/supabase/types"

type PlaceRow = Database["public"]["Tables"]["places"]["Row"]
type ExploreRow = Pick<PlaceRow,
  "id" | "name" | "badge" | "badge_color" | "rating" | "review_count" | "district" |
  "address" | "tags" | "story" | "image" | "category_id" | "price_range" | "latitude" | "longitude"
>

// Keep imported ratings intact when a place has no HYUN reviews.
function communityRating<T extends ExploreRow & { reviews?: { rating: number }[] }>(place: T) {
  const ratings = place.reviews
  if (!ratings?.length) return place
  const score = ratings.reduce((sum, row) => sum + Number(row.rating), 0) / ratings.length
  return { ...place, rating: Number(score.toFixed(1)), review_count: ratings.length }
}

/**
 * Lấy danh sách địa điểm nổi bật cho Trang chủ
 */
export async function getFeaturedPlaces(): Promise<FeaturedPlace[]> {
  if (!isSupabaseConfigured) {
    return FEATURED_PLACES
  }
  try {
    const supabase = createServerClient()
    const { data, error } = await supabase
      .from("places")
      .select("*, reviews(rating)")
      .eq("is_featured", true)
      .order("rating", { ascending: false })
      .limit(4)

    if (error || !data || data.length === 0) {
      // Thử fallback query top rating nếu chưa đánh dấu is_featured
      const fallbackQuery = await supabase
        .from("places")
        .select("*, reviews(rating)")
        .order("rating", { ascending: false })
        .limit(4)

      if (fallbackQuery.data && fallbackQuery.data.length > 0) {
        return mapPlacesToFeatured(fallbackQuery.data as PlaceRow[])
      }
      return FEATURED_PLACES
    }

    return mapPlacesToFeatured(data as PlaceRow[])
  } catch (err) {
    console.error("[placesService] getFeaturedPlaces error:", err)
    return FEATURED_PLACES
  }
}

function mapPlacesToFeatured(rows: PlaceRow[]): FeaturedPlace[] {
  return rows.map(communityRating).map((p) => ({
    id: p.id,
    name: p.name,
    image: p.image || "/img/card-sakura.png",
    rating: Number(p.rating) || 5.0,
    location: `${p.district}, ${p.city}`,
    badge: p.badge || "Nổi bật",
    tags: (p.tags || []).slice(0, 3).map((tag, idx) => ({
      label: tag,
      highlight: idx === 0,
    })),
    href: `/places/${p.id}`,
  }))
}

export function mapPlaceRowToExplore(p: ExploreRow): ExplorePlace {
  const categoryType = p.category_id || "khac"
  const priceText = p.price_range?.trim() || "Chưa cập nhật giá"

  return {
    id: p.id,
    name: p.name,
    badge: p.badge || "Địa điểm ngon",
    badgeColor: p.badge_color || "bg-[#FF5376]",
    rating: Number(p.rating) || 5.0,
    reviewCount: `${p.review_count ?? 0} đánh giá`,
    distance: 1.5,
    distanceText: "1.5 km",
    district: p.district || "TP. Hồ Chí Minh",
    address: p.address,
    tags: p.tags && p.tags.length > 0 ? p.tags : ["Món ngon"],
    description:
      p.story ||
      "Địa điểm ẩm thực chuẩn vị với không gian ấm cúng và phong cách phục vụ chu đáo.",
    image: p.image || "/img/card-sakura.png",
    categoryType,
    priceRange: p.price_range?.trim() ? priceBand(priceText) : "unknown",
    priceText,
    latitude:
      p.latitude !== null && p.latitude !== undefined
        ? Number(p.latitude)
        : undefined,
    longitude:
      p.longitude !== null && p.longitude !== undefined
        ? Number(p.longitude)
        : undefined,
  }
}

/**
 * Lấy toàn bộ danh sách địa điểm cho Trang Khám phá
 */
export async function getExplorePlaces(): Promise<ExplorePlace[]> {
  if (!isSupabaseConfigured) {
    return EXPLORE_PLACES
  }
  try {
    const supabase = createServerClient()
    const data = await readPlacePages((from, to) => supabase
      .from("places")
      .select("id,name,badge,badge_color,rating,review_count,district,address,tags,story,image,category_id,price_range,latitude,longitude,reviews(rating)", { count: "exact" })
      .order("id").range(from, to))
    if (!data.length) return EXPLORE_PLACES
    return data.map(communityRating).map(mapPlaceRowToExplore)
      .sort((a, b) => b.rating - a.rating)
  } catch (err) {
    console.error("[placesService] getExplorePlaces error:", err)
    return EXPLORE_PLACES
  }
}

/**
 * Lấy chi tiết địa điểm. Phần nhận xét được tải độc lập để luôn hiển thị dữ liệu mới.
 */
export async function getPlaceDetailById(
  id: string,
): Promise<PlaceDetailModel | null> {
  if (!isSupabaseConfigured) {
    try {
      return getPlaceDetail(id)
    } catch {
      return null
    }
  }
  try {
    const supabase = createServerClient()
    const { data: place, error: placeError } = await supabase
      .from("places")
      .select("*")
      .eq("id", id)
      .maybeSingle()

    if (placeError) {
      console.error("[placesService] placeError:", placeError)
    }

    if (!place) {
      // Fallback kiểm tra dữ liệu static hardcode phòng trường hợp id thuộc bộ cũ
      try {
        const staticPlace = getPlaceDetail(id)
        if (staticPlace) return staticPlace
      } catch {
        return null
      }
      return null
    }

    const p = place as PlaceRow


    // Parse JSONB cho menuItems & amenities
    let menuItems: MenuItem[] = []
    if (Array.isArray(p.menu_items)) {
      menuItems = (p.menu_items as unknown as MenuItem[])
    }

    let amenities: AmenityItem[] = []
    if (Array.isArray(p.amenities)) {
      amenities = (p.amenities as unknown as AmenityItem[])
    }
    if (amenities.length === 0) {
      amenities = [
        { icon: "📶", label: "Wi-Fi tốc độ cao" },
        { icon: "❄️", label: "Máy lạnh thoáng mát" },
        { icon: "🅿️", label: "Bãi đỗ xe thuận tiện" },
        { icon: "💳", label: "Thanh toán thẻ & chuyển khoản" },
      ]
    }

    return {
      id: p.id,
      name: p.name,
      categoryId: p.category_id || undefined,
      categoryBadge: p.badge || "Ẩm thực",
      badgeColor: p.badge_color || "bg-[#FF5376]",
      rating: Number(p.rating) || 5.0,
      reviewCount: `${p.review_count ?? 0} đánh giá`,
      priceRange: p.price_range || "Chưa cập nhật giá",
      city: p.city || "TP. Hồ Chí Minh",
      district: p.district || "Quận 1",
      address: p.address,
      hours: p.hours || "Chưa cập nhật giờ mở cửa",
      isOpen: true,
      phone: p.phone || "",
      image: p.image || "/img/card-sakura.png",
      tags: p.tags && p.tags.length > 0 ? p.tags : ["Món ngon"],
      story:
        p.story ||
        "Địa điểm ẩm thực mang hương vị truyền thống đậm đà, được chọn lọc kỹ lưỡng bởi đội ngũ HYUN.",
      menuItems,
      amenities,
      reviews: [],
    }
  } catch (err) {
    console.error("[placesService] getPlaceDetailById error:", err)
    try {
      return getPlaceDetail(id)
    } catch {
      return null
    }
  }
}

/**
 * Lấy danh sách IDs địa điểm tiêu biểu từ DB phục vụ generateStaticParams
 * Giới hạn top 30 địa điểm nổi bật để tối ưu thời gian build và tránh nghẽn kết nối DB,
 * các địa điểm khác sẽ được Next.js render theo nhu cầu khi có request (dynamicParams = true).
 */
export async function getAllPlaceIdsFromDb(): Promise<string[]> {
  if (!isSupabaseConfigured) {
    return ["sakura-restaurant", "luna-cafe", "bui-vien", "riverside-garden"]
  }
  try {
    const supabase = createServerClient()
    const { data } = await supabase
      .from("places")
      .select("id")
      .order("rating", { ascending: false })
      .limit(30)
    if (data && data.length > 0) {
      return (data as unknown as { id: string }[]).map((d) => d.id)
    }
    return ["sakura-restaurant", "luna-cafe", "bui-vien", "riverside-garden"]
  } catch {
    return ["sakura-restaurant", "luna-cafe", "bui-vien", "riverside-garden"]
  }
}

/**
 * Lấy danh sách địa điểm tương tự / gợi ý cùng gu
 * Ưu tiên:
 * 1. Cùng category_id (loại ẩm thực / quán ăn / cà phê)
 * 2. Cùng quận/huyện (district) hoặc thành phố (city)
 * 3. Trùng tags / phong cách ẩm thực
 * 4. Điểm đánh giá (rating) cao nhất
 */
export async function getRelatedPlaces(
  place: {
    id: string
    categoryId?: string | null
    district?: string | null
    city?: string | null
    tags?: string[] | null
  },
  limit: number = 3,
): Promise<ExplorePlace[]> {
  if (!isSupabaseConfigured) {
    return getStaticRelatedPlaces(place.id, limit)
  }
  try {
    const supabase = createServerClient()

    // Truy vấn song song các nhóm ứng viên tiềm năng
    const [districtRes, categoryRes, topRes] = await Promise.all([
      place.district
        ? supabase
            .from("places")
            .select("*")
            .neq("id", place.id)
            .eq("district", place.district)
            .order("rating", { ascending: false })
            .limit(12)
        : Promise.resolve({ data: [] as PlaceRow[], error: null }),
      place.categoryId
        ? supabase
            .from("places")
            .select("*")
            .neq("id", place.id)
            .eq("category_id", place.categoryId)
            .order("rating", { ascending: false })
            .limit(15)
        : Promise.resolve({ data: [] as PlaceRow[], error: null }),
      supabase
        .from("places")
        .select("*")
        .neq("id", place.id)
        .order("rating", { ascending: false })
        .limit(10),
    ])

    const pool = new Map<string, PlaceRow>()
    for (const item of [
      ...((districtRes.data as PlaceRow[]) || []),
      ...((categoryRes.data as PlaceRow[]) || []),
      ...((topRes.data as PlaceRow[]) || []),
    ]) {
      pool.set(item.id, item)
    }

    if (pool.size === 0) {
      return getStaticRelatedPlaces(place.id, limit)
    }

    // Chấm điểm mức độ liên quan (Relevance Scoring)
    const scored = Array.from(pool.values()).map((p) => {
      let score = 0

      // Ưu tiên cùng danh mục ẩm thực
      if (place.categoryId && p.category_id === place.categoryId) {
        score += 10
      }

      // Ưu tiên cùng khu vực quận/huyện
      if (place.district && p.district === place.district) {
        score += 8
      }

      // Cùng thành phố
      if (place.city && p.city === place.city) {
        score += 2
      }

      // Trùng tag ẩm thực / phong cách
      if (Array.isArray(place.tags) && Array.isArray(p.tags)) {
        const commonTags = p.tags.filter((t) => place.tags!.includes(t))
        score += commonTags.length * 3
      }

      // Điểm đánh giá thực tế
      score += (Number(p.rating) || 0) * 1.0

      return {
        item: p,
        score,
      }
    })

    scored.sort((a, b) => b.score - a.score)
    const topPlaces = scored.slice(0, limit).map((s) => mapPlaceRowToExplore(s.item))

    // Nếu số lượng kết quả chưa đủ limit, backfill thêm từ static
    if (topPlaces.length < limit) {
      const fallbackList = getStaticRelatedPlaces(place.id, limit)
      for (const fb of fallbackList) {
        if (!topPlaces.some((tp) => tp.id === fb.id) && topPlaces.length < limit) {
          topPlaces.push(fb)
        }
      }
    }

    return topPlaces
  } catch (err) {
    console.error("[placesService] getRelatedPlaces error:", err)
    return getStaticRelatedPlaces(place.id, limit)
  }
}

function getStaticRelatedPlaces(currentId: string, limit = 3): ExplorePlace[] {
  return EXPLORE_PLACES.filter((p) => p.id !== currentId).slice(0, limit)
}

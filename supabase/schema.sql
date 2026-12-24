-- ==============================================================================
-- HYUN (Minkura) Database Schema for Supabase
-- Designed for Next.js 15 App Router Food & Lifestyle Platform
-- Bulletproof Schema: Safe Execution on Fresh Supabase Projects
-- ==============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. CATEGORIES TABLE
CREATE TABLE IF NOT EXISTS public.categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  description TEXT,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. PLACES TABLE (1,086 Authentic Places in Southern Vietnam)
CREATE TABLE IF NOT EXISTS public.places (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  image TEXT NOT NULL,
  cover_image TEXT,
  rating NUMERIC(3, 1) DEFAULT 5.0,
  review_count INTEGER DEFAULT 0,
  address TEXT NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'TP. Hồ Chí Minh',
  category_id TEXT,
  badge TEXT,
  badge_color TEXT DEFAULT 'bg-[#FF5376]',
  price_range TEXT DEFAULT '50.000đ - 150.000đ',
  hours TEXT DEFAULT '09:00 - 22:00',
  phone TEXT DEFAULT '0901 234 567',
  story TEXT,
  tags TEXT[] DEFAULT '{}',
  amenities JSONB DEFAULT '[]'::jsonb,
  menu_items JSONB DEFAULT '[]'::jsonb,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  is_featured BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. PROFILES TABLE
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT 'Thực khách HYUN',
  email TEXT,
  avatar_url TEXT DEFAULT '/img/profile-avatar.png',
  bio TEXT DEFAULT 'Tín đồ ẩm thực, thích khám phá các quán ăn ngon và chia sẻ trải nghiệm.',
  phone TEXT,
  level TEXT DEFAULT 'Thực thần tập sự',
  points INTEGER DEFAULT 120,
  badges JSONB DEFAULT '["Check-in 10 quán", "Thành viên tích cực"]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. REVIEWS TABLE
CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id TEXT NOT NULL REFERENCES public.places(id) ON DELETE CASCADE,
  user_id UUID,
  author_name TEXT NOT NULL,
  author_avatar TEXT DEFAULT 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
  rating NUMERIC(3, 1) NOT NULL DEFAULT 5.0,
  comment TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. ARTICLES TABLE (Food Magazine, Editorial & Blogs)
CREATE TABLE IF NOT EXISTS public.articles (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  content TEXT[] NOT NULL DEFAULT '{}',
  content_html TEXT,
  quote_text TEXT,
  quote_author TEXT,
  cover_image TEXT NOT NULL,
  gallery TEXT[] DEFAULT '{}',
  category TEXT NOT NULL DEFAULT 'review',
  category_label TEXT NOT NULL DEFAULT 'Review Quán',
  tags TEXT[] DEFAULT '{}',
  author_name TEXT NOT NULL DEFAULT 'Biên tập viên',
  author_avatar TEXT NOT NULL DEFAULT '/img/profile-avatar.png',
  author_role TEXT NOT NULL DEFAULT 'Biên tập viên ẩm thực',
  user_id UUID,
  published_at TIMESTAMPTZ DEFAULT NOW(),
  read_time TEXT DEFAULT '5 phút đọc',
  related_place_id TEXT,
  recommended_dish TEXT,
  cost_per_person TEXT,
  rating NUMERIC(3, 1),
  rating_breakdown JSONB,
  pros TEXT,
  cons TEXT,
  views INTEGER DEFAULT 0,
  likes INTEGER DEFAULT 0,
  is_featured BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. ITINERARIES & SCHEDULES TABLES (Culinary Tour, Food Bookings & Multi-Itinerary)
CREATE TABLE IF NOT EXISTS public.itineraries (
  id TEXT PRIMARY KEY DEFAULT ('itin-' || substr(md5(random()::text), 1, 8)),
  user_id UUID NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  start_date DATE,
  end_date DATE,
  is_default BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.schedules (
  id TEXT PRIMARY KEY DEFAULT ('sch-' || substr(md5(random()::text), 1, 8)),
  user_id UUID,
  place_id TEXT REFERENCES public.places(id) ON DELETE CASCADE,
  itinerary_id TEXT REFERENCES public.itineraries(id) ON DELETE CASCADE,
  scheduled_date DATE NOT NULL DEFAULT CURRENT_DATE,
  time_slot TEXT NOT NULL DEFAULT '18:30 - 20:00',
  party_size INTEGER DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'confirmed',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.schedules 
ADD COLUMN IF NOT EXISTS itinerary_id TEXT REFERENCES public.itineraries(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_itineraries_user_id ON public.itineraries(user_id);
CREATE INDEX IF NOT EXISTS idx_schedules_itinerary_id ON public.schedules(itinerary_id);

-- RLS POLICIES FOR ITINERARIES
ALTER TABLE public.itineraries ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Users can view their own itineraries"
    ON public.itineraries FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can create their own itineraries"
    ON public.itineraries FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can update their own itineraries"
    ON public.itineraries FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can delete their own itineraries"
    ON public.itineraries FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full itineraries" ON public.itineraries FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 8. FAVORITES TABLE (User bookmarked places)
CREATE TABLE IF NOT EXISTS public.favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  place_id TEXT NOT NULL REFERENCES public.places(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, place_id)
);

-- 9. PERFORMANCE INDEXES
CREATE INDEX IF NOT EXISTS idx_places_district ON public.places(district);
CREATE INDEX IF NOT EXISTS idx_places_city ON public.places(city);
CREATE INDEX IF NOT EXISTS idx_places_featured ON public.places(is_featured);
CREATE INDEX IF NOT EXISTS idx_places_rating ON public.places(rating DESC);
CREATE INDEX IF NOT EXISTS idx_articles_published ON public.articles(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_place ON public.reviews(place_id);

-- 10. ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE public.places ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;

-- Public read permissions
DO $$ BEGIN
  CREATE POLICY "Allow public read places" ON public.places FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full places" ON public.places FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow public read categories" ON public.categories FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full categories" ON public.categories FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow public read reviews" ON public.reviews FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full reviews" ON public.reviews FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow public read articles" ON public.articles FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full articles" ON public.articles FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Profiles RLS Policies: Chỉ chủ tài khoản mới xem và chỉnh sửa hồ sơ chứa PII
DO $$ BEGIN
  CREATE POLICY "Users can read own profile" ON public.profiles
    FOR SELECT TO authenticated USING (auth.uid() = id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can insert own profile" ON public.profiles
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can update own profile" ON public.profiles
    FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full profiles" ON public.profiles FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Schedules RLS Policies: Chỉ user sở hữu mới có quyền xem & thao tác
DO $$ BEGIN
  CREATE POLICY "Users can read own schedules" ON public.schedules
    FOR SELECT TO authenticated USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can insert own schedules" ON public.schedules
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can update own schedules" ON public.schedules
    FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can delete own schedules" ON public.schedules
    FOR DELETE TO authenticated USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full schedules" ON public.schedules FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Favorites RLS Policies: Người dùng chỉ đọc và thao tác trên danh sách yêu thích của mình
DO $$ BEGIN
  CREATE POLICY "Users can read own favorites" ON public.favorites
    FOR SELECT TO authenticated USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can insert own favorites" ON public.favorites
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can delete own favorites" ON public.favorites
    FOR DELETE TO authenticated USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full favorites" ON public.favorites FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Articles & Reviews Insert Permissions
DO $$ BEGIN
  CREATE POLICY "Authenticated users can create articles" ON public.articles
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Authenticated users can create reviews" ON public.reviews
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 11. COUPLES & COUPLE REQUESTS (Cặp đôi & Lời mời ghép đôi)
CREATE TABLE IF NOT EXISTS public.couples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_1 UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_2 UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  anniversary_date DATE NOT NULL DEFAULT CURRENT_DATE,
  nickname_1 TEXT,
  nickname_2 TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'separated')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT check_distinct_users CHECK (user_1 <> user_2)
);

CREATE INDEX IF NOT EXISTS idx_couples_user_1 ON public.couples(user_1) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_couples_user_2 ON public.couples(user_2) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public.couple_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  receiver_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'canceled')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT check_distinct_request_users CHECK (sender_id <> receiver_id)
);

CREATE INDEX IF NOT EXISTS idx_couple_requests_receiver ON public.couple_requests(receiver_id, status);
CREATE INDEX IF NOT EXISTS idx_couple_requests_sender ON public.couple_requests(sender_id, status);

ALTER TABLE public.couples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.couple_requests ENABLE ROW LEVEL SECURITY;

-- Couples RLS: Chỉ 2 người trong cặp đôi mới được xem & cập nhật
DO $$ BEGIN
  CREATE POLICY "Users can read own couples" ON public.couples
    FOR SELECT TO authenticated USING (auth.uid() = user_1 OR auth.uid() = user_2);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can update own couples" ON public.couples
    FOR UPDATE TO authenticated USING (auth.uid() = user_1 OR auth.uid() = user_2);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full couples" ON public.couples FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Couple Requests RLS: Chỉ người gửi và người nhận mới có quyền xem & xử lý
DO $$ BEGIN
  CREATE POLICY "Users can read own couple requests" ON public.couple_requests
    FOR SELECT TO authenticated USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can insert own couple requests" ON public.couple_requests
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = sender_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can update own couple requests" ON public.couple_requests
    FOR UPDATE TO authenticated USING (auth.uid() = receiver_id OR auth.uid() = sender_id);
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full couple_requests" ON public.couple_requests FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 12. COUPLE MESSAGES (Lưu trữ tin nhắn cặp đôi)
CREATE TABLE IF NOT EXISTS public.couple_messages (
  id TEXT PRIMARY KEY DEFAULT ('msg-' || substr(md5(random()::text), 1, 10)),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  type TEXT DEFAULT 'text',
  status TEXT DEFAULT 'sent',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_couple_messages_lookup ON public.couple_messages(couple_id, created_at DESC);

ALTER TABLE public.couple_messages ENABLE ROW LEVEL SECURITY;

-- Couple Messages RLS: Chỉ người trong cặp đôi mới được xem & gửi tin nhắn
DO $$ BEGIN
  CREATE POLICY "Users can read own couple messages" ON public.couple_messages
    FOR SELECT TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.couples c
        WHERE c.id = couple_messages.couple_id
        AND (c.user_1 = auth.uid() OR c.user_2 = auth.uid())
      )
    );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can insert own couple messages" ON public.couple_messages
    FOR INSERT TO authenticated
    WITH CHECK (
      auth.uid() = sender_id
      AND EXISTS (
        SELECT 1 FROM public.couples c
        WHERE c.id = couple_messages.couple_id
        AND (c.user_1 = auth.uid() OR c.user_2 = auth.uid())
      )
    );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Allow service_role full couple_messages" ON public.couple_messages FOR ALL TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Chỉ API phía máy chủ ghi dữ liệu. Góp ý thuộc về người gửi, trả lời đánh giá được công khai.
BEGIN;
CREATE TABLE IF NOT EXISTS public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  schedule_id text REFERENCES public.schedules(id) ON DELETE SET NULL,
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 150),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','processing','resolved')),
  reply text CHECK (char_length(reply) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS feedback_user_date ON public.feedback(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS feedback_status_date ON public.feedback(status, created_at DESC);
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.feedback TO authenticated;
DO $admin$ BEGIN
  CREATE POLICY feedback_owner_read ON public.feedback FOR SELECT TO authenticated USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN null; END $admin$;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback TO service_role;

CREATE TABLE IF NOT EXISTS public.review_replies (
  review_id uuid PRIMARY KEY REFERENCES public.reviews(id) ON DELETE CASCADE,
  reply text NOT NULL CHECK (char_length(btrim(reply)) BETWEEN 1 AND 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.review_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_replies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.review_replies TO anon, authenticated;
DO $admin$ BEGIN
  CREATE POLICY review_replies_read ON public.review_replies FOR SELECT TO anon, authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN null; END $admin$;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.review_replies TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;



-- Migration: Tạo bảng itineraries và bổ sung cột itinerary_id cho bảng schedules
-- Chạy script này trong Supabase Dashboard -> SQL Editor để kích hoạt tính năng nhiều lịch trình (Multi-Itineraries)

-- 1. Tạo bảng itineraries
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

-- 2. Thêm cột itinerary_id vào bảng schedules nếu chưa có
ALTER TABLE public.schedules 
ADD COLUMN IF NOT EXISTS itinerary_id TEXT REFERENCES public.itineraries(id) ON DELETE CASCADE;

-- 3. Tạo index tăng tốc truy vấn
CREATE INDEX IF NOT EXISTS idx_itineraries_user_id ON public.itineraries(user_id);
CREATE INDEX IF NOT EXISTS idx_schedules_itinerary_id ON public.schedules(itinerary_id);

-- 4. Phân quyền bảo mật Row Level Security (RLS)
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
  CREATE POLICY "Allow service_role full itineraries" 
    ON public.itineraries FOR ALL 
    TO service_role 
    USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Migration: Cấp quyền RLS cho người dùng thao tác trên bảng public.schedules
-- Chạy script này trong Supabase Dashboard -> SQL Editor

ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own schedules" ON public.schedules;
DROP POLICY IF EXISTS "Users can insert own schedules" ON public.schedules;
DROP POLICY IF EXISTS "Users can update own schedules" ON public.schedules;
DROP POLICY IF EXISTS "Users can delete own schedules" ON public.schedules;
DROP POLICY IF EXISTS "Allow service_role full schedules" ON public.schedules;

-- 1. Quyền xem lịch hẹn của chính mình
CREATE POLICY "Users can read own schedules" ON public.schedules
  FOR SELECT TO authenticated 
  USING (auth.uid() = user_id);

-- 2. Quyền tạo mới lịch hẹn của chính mình
CREATE POLICY "Users can insert own schedules" ON public.schedules
  FOR INSERT TO authenticated 
  WITH CHECK (auth.uid() = user_id);

-- 3. Quyền cập nhật lịch hẹn của chính mình
CREATE POLICY "Users can update own schedules" ON public.schedules
  FOR UPDATE TO authenticated 
  USING (auth.uid() = user_id) 
  WITH CHECK (auth.uid() = user_id);

-- 4. Quyền xóa lịch hẹn của chính mình
CREATE POLICY "Users can delete own schedules" ON public.schedules
  FOR DELETE TO authenticated 
  USING (auth.uid() = user_id);

-- 5. Quyền toàn quyền cho service_role
CREATE POLICY "Allow service_role full schedules" ON public.schedules
  FOR ALL TO service_role 
  USING (true) 
  WITH CHECK (true);

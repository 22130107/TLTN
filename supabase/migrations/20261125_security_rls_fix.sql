-- Security Migration: Fix overly permissive RLS policies that leaked data to anon/public roles
-- Run this script in Supabase Dashboard -> SQL Editor for your active project.

-- 1. Drop insecure policies missing `TO service_role` or allowing public PII read
DROP POLICY IF EXISTS "Allow service_role full places" ON public.places;
DROP POLICY IF EXISTS "Allow service_role full categories" ON public.categories;
DROP POLICY IF EXISTS "Allow service_role full reviews" ON public.reviews;
DROP POLICY IF EXISTS "Allow service_role full articles" ON public.articles;
DROP POLICY IF EXISTS "Allow public read profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow service_role full profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow service_role full schedules" ON public.schedules;
DROP POLICY IF EXISTS "Allow service_role full favorites" ON public.favorites;

-- 2. Recreate service_role policies scoped strictly TO service_role
CREATE POLICY "Allow service_role full places" ON public.places
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "Allow service_role full categories" ON public.categories
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "Allow service_role full reviews" ON public.reviews
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "Allow service_role full articles" ON public.articles
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "Allow service_role full profiles" ON public.profiles
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "Allow service_role full schedules" ON public.schedules
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "Allow service_role full favorites" ON public.favorites
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 3. Restrict profiles access strictly to the authenticated profile owner
DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;

CREATE POLICY "Users can read own profile" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- 4. Optional tables (apply only if these tables exist in your Supabase project)
DO $$ BEGIN
  IF to_regclass('public.itineraries') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Allow service_role full itineraries" ON public.itineraries';
    EXECUTE 'CREATE POLICY "Allow service_role full itineraries" ON public.itineraries FOR ALL TO service_role USING (true) WITH CHECK (true)';
  END IF;
  IF to_regclass('public.couples') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Allow service_role full couples" ON public.couples';
    EXECUTE 'CREATE POLICY "Allow service_role full couples" ON public.couples FOR ALL TO service_role USING (true) WITH CHECK (true)';
  END IF;
  IF to_regclass('public.couple_requests') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Allow service_role full couple_requests" ON public.couple_requests';
    EXECUTE 'CREATE POLICY "Allow service_role full couple_requests" ON public.couple_requests FOR ALL TO service_role USING (true) WITH CHECK (true)';
  END IF;
  IF to_regclass('public.couple_messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Allow service_role full couple_messages" ON public.couple_messages';
    EXECUTE 'CREATE POLICY "Allow service_role full couple_messages" ON public.couple_messages FOR ALL TO service_role USING (true) WITH CHECK (true)';
  END IF;
END $$;

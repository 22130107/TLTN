-- Migration: Add location columns to public.profiles table
-- Run this script in Supabase Dashboard -> SQL Editor if you wish to persist coordinates directly in the profiles table.
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS location_name TEXT DEFAULT 'TP. Hồ Chí Minh',
ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;

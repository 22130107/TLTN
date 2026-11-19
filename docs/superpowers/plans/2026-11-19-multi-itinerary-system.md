# Multi-Itinerary System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable users to create, manage, and switch between multiple independent food tour itineraries with dynamic Interactive Map and Timeline updates, custom itinerary names/dates, and place assignment from detail pages.

**Architecture:** A dedicated `public.itineraries` table in Supabase PostgreSQL linked via `itinerary_id` to `public.schedules`. Client-side reactive services in Next.js 15 App Router handle CRUD and fallback migration, while `ScheduleExplorer` hosts an interactive itinerary tab bar, modal dialogs, and filters pins/timeline cards by active itinerary.

**Tech Stack:** Next.js 15 (App Router, React 19, TypeScript), Tailwind CSS, Supabase PostgreSQL with Row Level Security (RLS), Leaflet/OpenStreetMap.

## Global Constraints
- Strictly enforce Supabase Row Level Security (RLS) on `public.itineraries` (`auth.uid() = user_id`).
- Ensure 100% backward compatibility for existing schedule records with `itinerary_id IS NULL` by automatically attributing them to a default itinerary.
- Keep UI consistent with project styling: Neo-brutalism accents (borders `#1E293B`, shadows `[3px_3px_0px_#1E293B]`, primary `#FF5376`, background `#FFF5EF`).
- `npm run build` must succeed with 0 errors.
- Always run `python -m graphify update .` after changes.

---

### Task 1: Database Migration & Schema Definition

**Files:**
- Modify: `supabase/schema.sql:110-145`
- Modify: `src/lib/supabase/types.ts`

**Interfaces:**
- Consumes: Existing `public.schedules` table in Supabase.
- Produces: `public.itineraries` table and updated `Database["public"]["Tables"]["itineraries"]` and `schedules` TypeScript types.

- [ ] **Step 1: Update `supabase/schema.sql`**
Add the `public.itineraries` table, foreign key on `public.schedules`, indexes, and RLS policies:

```sql
-- ITINERARIES TABLE (Multiple food tour itineraries)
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

ALTER TABLE public.schedules 
ADD COLUMN IF NOT EXISTS itinerary_id TEXT REFERENCES public.itineraries(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_itineraries_user_id ON public.itineraries(user_id);
CREATE INDEX IF NOT EXISTS idx_schedules_itinerary_id ON public.schedules(itinerary_id);

-- RLS POLICIES FOR ITINERARIES
ALTER TABLE public.itineraries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own itineraries"
  ON public.itineraries FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own itineraries"
  ON public.itineraries FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own itineraries"
  ON public.itineraries FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own itineraries"
  ON public.itineraries FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
```

- [ ] **Step 2: Update `src/lib/supabase/types.ts`**
Add `itineraries` table definition with `Row`, `Insert`, `Update`, and add `itinerary_id: string | null` to `schedules`.

- [ ] **Step 3: Verification**
Verify type correctness with `npx tsc --noEmit`.

---

### Task 2: Type Definitions & Itinerary Service

**Files:**
- Modify: `src/types/profile.ts`
- Create: `src/services/itineraryClientService.ts`
- Modify: `src/services/scheduleClientService.ts`

**Interfaces:**
- Consumes: Supabase client `@/lib/supabase/client`.
- Produces: `Itinerary` type, `getUserItineraries`, `createItinerary`, `updateItinerary`, `deleteItinerary`, and updated `createScheduleInDb`.

- [ ] **Step 1: Update `src/types/profile.ts`**
Add `Itinerary` interface and add optional `itineraryId?: string` to `ScheduleItem`.

- [ ] **Step 2: Create `src/services/itineraryClientService.ts`**
Implement:
```typescript
import { supabase } from "@/lib/supabase/client"
import type { Itinerary } from "@/types/profile"

export interface CreateItineraryInput {
  userId: string
  title: string
  description?: string
  startDate?: string
  endDate?: string
  isDefault?: boolean
}

export async function getUserItineraries(userId: string): Promise<Itinerary[]>
export async function createItinerary(input: CreateItineraryInput): Promise<{ success: boolean; data?: Itinerary; error?: string }>
export async function updateItinerary(id: string, input: Partial<CreateItineraryInput>): Promise<{ success: boolean; error?: string }>
export async function deleteItinerary(id: string): Promise<{ success: boolean; error?: string }>
```
Include logic in `getUserItineraries` to auto-provision a default itinerary if the user has orphaned schedules with `itinerary_id IS NULL`.

- [ ] **Step 3: Update `src/services/scheduleClientService.ts`**
Add `itineraryId?: string` support into `CreateScheduleInput`, `UpdateScheduleInput`, `createScheduleInDb`, and `createBatchSchedulesInDb`.

- [ ] **Step 4: Verification**
Verify with `npx tsc --noEmit`.

---

### Task 3: Modals for Creating & Editing Itineraries

**Files:**
- Create: `src/components/schedule/CreateItineraryModal.tsx`
- Create: `src/components/schedule/EditItineraryModal.tsx`

**Interfaces:**
- Consumes: `createItinerary`, `updateItinerary`, `deleteItinerary` from `src/services/itineraryClientService.ts`.
- Produces: Modal components with form validation, date pickers, and delete confirmations.

- [ ] **Step 1: Create `CreateItineraryModal.tsx`**
Fields: Title (required), Start Date, End Date, Description.
Actions: Save, Cancel. Neo-brutalism design consistent with other modals.

- [ ] **Step 2: Create `EditItineraryModal.tsx`**
Fields: Title, Start Date, End Date, Description.
Actions: Save Changes, Delete Itinerary (with confirmation step).

- [ ] **Step 3: Verification**
Verify with `npx tsc --noEmit`.

---

### Task 4: Itinerary Selector & Integration in `ScheduleExplorer.tsx`

**Files:**
- Create: `src/components/schedule/ItinerarySelectorBar.tsx`
- Modify: `src/components/schedule/ScheduleExplorer.tsx`
- Modify: `src/components/schedule/CreateScheduleModal.tsx`

**Interfaces:**
- Consumes: `Itinerary`, `ScheduleItem`, `getUserItineraries`.
- Produces: Interactive itinerary tab bar, filtering stops by active itinerary ID, and seamless modal dialog integrations.

- [ ] **Step 1: Create `ItinerarySelectorBar.tsx`**
Renders horizontal list of itineraries with badges, items count, active state, "+ Tạo Lịch Trình" button, and "Cài đặt / Sửa" button for the active itinerary.

- [ ] **Step 2: Update `CreateScheduleModal.tsx`**
Add an "Itinerary" selection field: dropdown listing all user's itineraries, defaulting to the currently active itinerary.

- [ ] **Step 3: Update `ScheduleExplorer.tsx`**
Integrate `itineraries` state, active itinerary ID, filter schedules by `itinerary_id`, and handle empty itinerary state.

- [ ] **Step 4: Verification**
Verify build with `npx tsc --noEmit`.

---

### Task 5: Place Detail "+ Thêm Vào Lịch Trình" Multi-Itinerary Support

**Files:**
- Modify: `src/components/detail/ModernPlaceDetailSidebar.tsx`

**Interfaces:**
- Consumes: `getUserItineraries`, `createScheduleInDb`.
- Produces: An itinerary picker modal/dropdown when adding a place from `/places/[id]`.

- [ ] **Step 1: Update `ModernPlaceDetailSidebar.tsx`**
When user clicks "+ Thêm Vào Lịch Trình":
- Check auth (prompt login if not logged in).
- Fetch user itineraries.
- If user has 0 itineraries, create a default one or let user name one.
- Display a modal allowing user to choose which itinerary, date, and time slot to add the place to.

- [ ] **Step 2: Verification**
Verify with `npx tsc --noEmit`.

---

### Task 6: Comprehensive Verification & Knowledge Graph Sync

**Files:**
- All touched files.

- [ ] **Step 1: Run production build**
Execute `npm run build` to confirm all 65+ routes compile cleanly without type or lint errors.

- [ ] **Step 2: Update Knowledge Graph**
Execute `python -m graphify update .` to sync newly added files and symbols into `graphify-out/`.

- [ ] **Step 3: Git Commit**
Commit all implementation files to git.

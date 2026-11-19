# Multi-Itinerary System Design Specification

## 1. Overview & Objective
Currently, the schedule feature (`/schedule`) allows users to manage only a single flat list of scheduled appointments / stops. 
This specification defines the multi-itinerary system, enabling users to:
1. Create, rename, edit, and delete multiple independent itineraries (e.g. "Food tour Quận 1", "Hẹn hò cuối tuần", "Khám phá ẩm thực Chợ Lớn").
2. Assign individual places/stops to specific itineraries.
3. Switch seamlessly between itineraries on the `/schedule` page, dynamically updating both the Interactive Map and the Timeline.
4. Select which itinerary to add a place to when clicking "+ Thêm Vào Lịch Trình" on place detail pages (`/places/[id]`).
5. Ensure backward compatibility with existing single-schedule records by automatically grouping unassigned items into a default itinerary.

---

## 2. Architecture & Data Model

### 2.1 Database Schema (Supabase PostgreSQL)

#### New Table: `public.itineraries`
```sql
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

CREATE INDEX IF NOT EXISTS idx_itineraries_user_id ON public.itineraries(user_id);
```

#### Updated Table: `public.schedules`
Add `itinerary_id` column:
```sql
ALTER TABLE public.schedules 
ADD COLUMN IF NOT EXISTS itinerary_id TEXT REFERENCES public.itineraries(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_schedules_itinerary_id ON public.schedules(itinerary_id);
```

#### Row Level Security (RLS)
- `itineraries`:
  - `SELECT`: `auth.uid() = user_id`
  - `INSERT`: `auth.uid() = user_id`
  - `UPDATE`: `auth.uid() = user_id`
  - `DELETE`: `auth.uid() = user_id`
- `schedules`:
  - Retain strict `auth.uid() = user_id` for all operations.

---

## 3. TypeScript Interfaces & Types

### 3.1 `src/types/profile.ts`
```typescript
export interface Itinerary {
  id: string
  userId: string
  title: string
  description?: string
  startDate?: string
  endDate?: string
  isDefault: boolean
  createdAt?: string
  updatedAt?: string
  itemsCount?: number
}

export interface ScheduleItem {
  id: string
  itineraryId?: string
  placeId: string
  userId?: string
  placeName: string
  category: string
  address: string
  date: string
  time: string
  status: ScheduleStatus
  coordinates: LocationCoordinate
  guestsCount: number
  signatureDish: string
  notes: string
  imageUrl: string
}
```

---

## 4. Client & Server Services

### 4.1 `src/services/itineraryClientService.ts`
Provide client-side Supabase CRUD functions:
- `getUserItineraries(userId: string): Promise<Itinerary[]>`
  - Fetches all itineraries for user, orders by `is_default DESC, created_at ASC`.
  - If user has schedules with `itinerary_id IS NULL`, automatically creates a default itinerary "Lịch trình chính" and assigns orphaned schedules to it.
- `createItinerary(input: CreateItineraryInput): Promise<Itinerary>`
- `updateItinerary(id: string, input: UpdateItineraryInput): Promise<boolean>`
- `deleteItinerary(id: string): Promise<boolean>` (cascades to associated schedule items).

### 4.2 `src/services/scheduleClientService.ts`
Update functions:
- `createScheduleInDb(item: CreateScheduleInput & { itineraryId?: string })`
- `createBatchSchedulesInDb(items: Array<CreateScheduleInput & { itineraryId?: string }>)`
- `deleteScheduleInDb(id: string)`
- `updateScheduleInDb(id: string, input: UpdateScheduleInput & { itineraryId?: string })`

---

## 5. UI/UX Components

### 5.1 Itinerary Selector Bar (`ScheduleExplorer.tsx` & `ItineraryHeaderBar.tsx`)
- Displays horizontal scrollable/wrapped tabs for each itinerary:
  - Active itinerary highlighted with `#FF5376` badge and item counter (e.g. `Tour Q1 (3)`).
  - Quick action "+ Lịch Trình Mới" button opening `CreateItineraryModal`.
  - Dropdown/menu on active itinerary: "Chỉnh sửa tên / ngày" (`EditItineraryModal`) and "Xóa lịch trình".
- Status filter tabs (`Tất cả`, `Sắp tới`, `Đã ghé`) apply to the currently selected itinerary.

### 5.2 Modal: `CreateItineraryModal.tsx`
- Fields:
  - Tên lịch trình (e.g. "Food Tour Chợ Lớn cuối tuần") - Required.
  - Ngày bắt đầu & Ngày kết thúc - Optional.
  - Ghi chú / Mô tả ngắn - Optional.
- Validation: Non-empty title.
- Actions: Cancel, Create.

### 5.3 Modal: `EditItineraryModal.tsx`
- Edit title, description, dates.
- Option to delete itinerary with confirmation modal.

### 5.4 Modal: `CreateScheduleModal.tsx` (Adding a place to an itinerary)
- Added selector: "Thêm vào lịch trình nào?" (Dropdown of user's itineraries, defaulting to currently selected itinerary).
- Quick inline button to "+ Tạo lịch trình mới" if user wants to start a fresh itinerary.

### 5.5 Place Detail Integration (`ModernPlaceDetailSidebar.tsx`)
- Clicking "+ Thêm Vào Lịch Trình" on `/places/[id]`:
  - If user is not logged in: prompts `openAuthModal("login")`.
  - If logged in: opens a modal or selector showing user's itineraries so they can pick which itinerary to add this place to, along with date/time slot.

### 5.6 Interactive Map & Timeline Sync
- Only pins belonging to the active itinerary are plotted on `InteractiveMap`.
- `ScheduleTimeline` displays the sequence of stops for the active itinerary.
- When an itinerary is empty: renders a clean, welcoming Empty State with a "+ Thêm Điểm Đến Đầu Tiên" CTA button.

---

## 6. Error Handling & Edge Cases
1. **User with no itineraries:**
   - Auto-provision a default "Lịch trình ẩm thực chính" upon first access or creation.
2. **Deleting the active itinerary:**
   - Automatically fall back to the next available itinerary, or recreate a default empty itinerary if it was the last one.
3. **Unauthenticated visitor:**
   - Displays demo preview mode with prompt to log in when attempting any write actions.
4. **Offline / Network errors:**
   - Graceful toasts / error banners with retry capability.

---

## 7. Verification & Testing Plan
1. **Schema Check:** Run SQL migration in `supabase/schema.sql` and verify type generation.
2. **Unit / Integration Flows:**
   - Create 2 distinct itineraries ("Tour 1", "Tour 2").
   - Add places to "Tour 1" and places to "Tour 2".
   - Switch tabs between "Tour 1" and "Tour 2"; verify map pins and timeline update accurately.
   - Edit itinerary name; verify updated name appears on tabs.
   - Delete an itinerary; verify items are deleted and active tab falls back cleanly.
   - From place detail `/places/[id]`, add to a chosen itinerary; verify it appears in that itinerary.
3. **Build & Quality:**
   - `npm run build` passes with zero errors.
   - `python -m graphify update .` executed to keep code graph up to date.

# Smart Date Tour & Route Planner - Budget Suggester Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mở rộng tính năng "Lập Tour Hẹn Hò" với khả năng **Tự động đề xuất lịch trình quán ăn phù hợp với Ngân sách (Budget)**, cân đối tiền ăn uống + tiền xăng xe, hỗ trợ các phong cách hẹn hò (Ăn chính + Cafe chill / Ăn vặt dạo phố / Sang trọng lãng mạn) và nút đổi phương án (Shuffle/Reroll).

**Architecture:** 
- Phía dữ liệu & logic: `src/types/tourPlanner.ts` mở rộng kiểu dữ liệu ngân sách; `src/services/tourBudgetSuggester.ts` phân tích `price_range`, khoảng cách địa lý và phong cách hẹn hò để chọn combo quán tối ưu $\le$ Budget.
- Phía giao diện: `src/components/schedule/SmartDateTourModal.tsx` tích hợp khối đề xuất tự động ở đầu Bước 2, kèm thanh đo chi tiêu và nút Shuffle.

**Tech Stack:** Next.js 15, React 19, TypeScript, Supabase, Tailwind CSS v4.

---

### Task 1: Cập nhật Types cho Budget & Date Tour Vibe (`src/types/tourPlanner.ts`)

**Files:**
- Modify: `src/types/tourPlanner.ts`

- [ ] **Step 1: Bổ sung kiểu `DateTourVibe` và `TourBudgetConfig`**
- [ ] **Step 2: Chạy `npx tsc --noEmit`**
- [ ] **Step 3: Commit**

---

### Task 2: Xây dựng Service Đề xuất theo Ngân sách (`src/services/tourBudgetSuggester.ts`) & Unit Test

**Files:**
- Create: `src/services/tourBudgetSuggester.ts`
- Create: `test/tourBudgetSuggester.test.mjs`

- [ ] **Step 1: Viết test `test/tourBudgetSuggester.test.mjs` kiểm tra trích xuất giá và đề xuất**
- [ ] **Step 2: Chạy `node --test test/tourBudgetSuggester.test.mjs`**
- [ ] **Step 3: Triển khai `src/services/tourBudgetSuggester.ts`**
- [ ] **Step 4: Chạy `npx tsc --noEmit`**
- [ ] **Step 5: Commit**

---

### Task 3: Tích hợp Giao diện Đề xuất Ngân Sách vào `SmartDateTourModal.tsx`

**Files:**
- Modify: `src/components/schedule/SmartDateTourModal.tsx`

- [ ] **Step 1: Thêm state ngân sách, phong cách hẹn hò và hàm xử lý đề xuất**
- [ ] **Step 2: Thêm giao diện chọn ngân sách (ô nhập + nút nhanh 200k, 350k, 500k, 800k, 1.5tr)**
- [ ] **Step 3: Thêm nút "✨ Tự động gợi ý theo ngân sách", thanh đo chi tiêu và nút "🎲 Đổi gợi ý khác"**
- [ ] **Step 4: Chạy `npx tsc --noEmit`**
- [ ] **Step 5: Commit**

---

### Task 4: Kiểm tra toàn diện & Cập nhật Knowledge Graph

- [ ] **Step 1: Chạy test unit**
- [ ] **Step 2: Chạy `npx tsc --noEmit`**
- [ ] **Step 3: Kiểm tra server HTTP `http://localhost:3000/schedule`**
- [ ] **Step 4: Chạy `npm run graphify:update`**
- [ ] **Step 5: Commit hoàn tất**

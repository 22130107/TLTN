# Multi-Image WebP Upload & Article Gallery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép người dùng tải lên nhiều ảnh từ máy tính trong modal tạo bài viết, tự động nén sang WebP trên trình duyệt, lưu lên Cloudflare R2, chọn ảnh bìa chính và hiển thị bộ sưu tập ảnh (Gallery) trong bài viết chi tiết.

**Architecture:** Tách logic nén ảnh Canvas sang `.webp` và gọi `/api/upload` thành module tiện ích dùng chung (`src/utils/imageCompression.ts`). Mở rộng `Article` và `articlesService` để lưu và đọc trường `gallery TEXT[]` đã có sẵn trên Supabase. Nâng cấp khối Ảnh bìa trong `CreatePlaceArticleModal.tsx` thành trình quản lý ảnh bìa + album, và bổ sung component `ArticleGallery.tsx` có Lightbox trong `ArticleDetailContent.tsx`.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS v4, HTML5 Canvas API, Cloudflare R2 (`/api/upload`), Supabase.

## Global Constraints
- Nén ảnh phía client sang định dạng `image/webp` trước khi upload lên `/api/upload` (`folder = "articles"`).
- Giới hạn kích thước tối đa mỗi file upload <= 5MB (theo giới hạn của `/api/upload`).
- Giao diện giữ nguyên phong cách Neo-brutalism (`border-[#1E293B]`, `shadow-[...#1E293B]`).
- Giữ nguyên tùy chọn nhập URL và chọn nhanh ảnh sẵn có từ quán ăn.

---

### Task 1: Tạo tiện ích nén WebP và upload R2 (`src/utils/imageCompression.ts`)

**Files:**
- Create: `src/utils/imageCompression.ts`

**Interfaces:**
- Produces:
  - `CompressedImageResult`: `{ file: File; originalSize: number; compressedSize: number; width: number; height: number }`
  - `compressImageToWebP(file: File, options?: { maxWidth?: number; maxHeight?: number; quality?: number }): Promise<CompressedImageResult>`
  - `uploadImageToR2(file: File, folder?: string): Promise<{ url: string; size: number; mimeType: string; name: string }>`

- [ ] **Step 1: Tạo `src/utils/imageCompression.ts` với hàm `compressImageToWebP` dùng HTML5 Canvas và fallback resize nếu > 4.5MB**
- [ ] **Step 2: Thêm hàm `uploadImageToR2` đính kèm Supabase Bearer token gọi `POST /api/upload`**

---

### Task 2: Mở rộng Types và `articlesService.ts` hỗ trợ `gallery`

**Files:**
- Modify: `src/types/article.ts:9-52`
- Modify: `src/lib/supabase/types.ts:296-452`
- Modify: `src/services/articlesService.ts:115-163, 509-575`

**Interfaces:**
- Produces: `gallery?: string[]` trên `Article` và `CreatePlaceArticleInput`; `gallery?: string[] | null` trên `articles.Row/Insert/Update`.

- [ ] **Step 1: Thêm `gallery?: string[]` vào `Article` và `CreatePlaceArticleInput` trong `src/types/article.ts`**
- [ ] **Step 2: Thêm `gallery?: string[] | null` vào `articles` Row/Insert/Update trong `src/lib/supabase/types.ts`**
- [ ] **Step 3: Cập nhật `mapRowToArticle` và `createPlaceArticle` trong `src/services/articlesService.ts` để đọc/ghi mảng `gallery` (đã loại bỏ phần tử trùng lặp)**

---

### Task 3: Nâng cấp Block 2 trong `CreatePlaceArticleModal.tsx`

**Files:**
- Modify: `src/components/detail/CreatePlaceArticleModal.tsx`

**Interfaces:**
- Consumes: `compressImageToWebP`, `uploadImageToR2` từ `@/utils/imageCompression`; `gallery?: string[]` trong `CreatePlaceArticleInput`.

- [ ] **Step 1: Bổ sung state quản lý danh sách ảnh `galleryItems` (`{ url: string; sizeKB?: number; isLocal?: boolean }[]`), `isUploadingImages`, `uploadProgress`, `isDragging`**
- [ ] **Step 2: Viết hàm `handleLocalFilesUpload(files: FileList | File[])` thực hiện kiểm tra đăng nhập, lọc file ảnh, nén lần lượt sang WebP, upload lên R2, thêm vào `galleryItems` và tự động chọn ảnh đầu tiên làm `coverImage` nếu chưa có ảnh bìa**
- [ ] **Step 3: Viết giao diện Dropzone / nút chọn nhiều file (`multiple`), hiển thị lưới thumbnail cho phép chọn ảnh bìa chính (`★ Đặt làm ảnh bìa`), xóa ảnh (`✕`), thêm URL thủ công vào album, và chọn nhanh ảnh từ quán ăn**
- [ ] **Step 4: Truyền `gallery` khi submit form `createPlaceArticle`**

---

### Task 4: Hiển thị Gallery & Lightbox trên bài viết (`ArticleGallery.tsx`, `ArticleDetailContent.tsx`, `PlaceArticlesSection.tsx`)

**Files:**
- Create: `src/components/articles/ArticleGallery.tsx`
- Modify: `src/components/articles/ArticleDetailContent.tsx`
- Modify: `src/components/detail/PlaceArticlesSection.tsx`

- [ ] **Step 1: Tạo `src/components/articles/ArticleGallery.tsx` (Client Component) hiển thị lưới ảnh + modal Lightbox xem phóng to và chuyển ảnh trái/phải, đóng bằng Escape**
- [ ] **Step 2: Nhúng `ArticleGallery` vào `ArticleDetailContent.tsx` khi `article.gallery && article.gallery.length > 0`**
- [ ] **Step 3: Hiển thị huy hiệu số lượng ảnh (`🖼️ N ảnh`) trên thẻ bài viết trong `PlaceArticlesSection.tsx` khi bài viết có nhiều ảnh**

---

### Task 5: Kiểm tra build & cập nhật graphify

- [ ] **Step 1: Chạy `npx tsc --noEmit`**
- [ ] **Step 2: Chạy `npm run build`**
- [ ] **Step 3: Chạy `npm run graphify:update`**

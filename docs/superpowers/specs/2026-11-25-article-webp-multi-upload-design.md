# Design Specification: Multi-Image Local Upload with WebP Compression & Article Gallery

## 1. Overview
Nâng cấp tính năng hình ảnh trong modal tạo bài viết (`CreatePlaceArticleModal`) và hiển thị bài viết (`ArticleDetailContent`, `PlaceArticlesSection`): cho phép người dùng tải lên **nhiều ảnh từ thiết bị cá nhân (local)** cùng lúc, **tự động nén sang định dạng WebP ở phía trình duyệt**, tải lên Cloudflare R2 qua `/api/upload`, quản lý bộ sưu tập ảnh (Gallery) và chọn 1 ảnh làm **Ảnh bìa chính (Cover Image)**.

## 2. Client-Side WebP Compression & Upload Utility
File: `src/utils/imageCompression.ts`

### 2.1. `compressImageToWebP(file, options)`
- Đầu vào: `File` ảnh bất kỳ (`image/jpeg`, `image/png`, `image/webp`, `image/avif`, v.v.) và tùy chọn `{ maxWidth = 1920, maxHeight = 1920, quality = 0.85 }`.
- Xử lý bằng Canvas API trên trình duyệt:
  - Đọc ảnh qua `Image` / `URL.createObjectURL` (luôn thu hồi URL bằng `URL.revokeObjectURL` trong `finally`).
  - Tính toán kích thước mới giữ nguyên tỉ lệ khung hình (`aspect ratio`), không phóng to ảnh nhỏ hơn giới hạn.
  - Vẽ lên `<canvas>` và xuất ra `Blob` với `mimeType = "image/webp"`.
  - Nếu dung lượng sau nén vẫn > 4.5MB (gần ngưỡng 5MB của `/api/upload`), tự động nén lại với `quality = 0.7` và `maxWidth = 1440`.
  - Đổi đuôi file đầu ra thành `.webp`.
- Đầu ra: `{ file: File, originalSize: number, compressedSize: number, width: number, height: number }`.

### 2.2. `uploadImageToR2(file, folder)`
- Lấy access token từ `supabase.auth.getSession()` và đính kèm header `Authorization: Bearer <token>` (giống `EditProfileModal`).
- Gửi `POST /api/upload` với `FormData` (`file`, `folder = "articles"`).
- Trả về `{ url: string, size: number, mimeType: string, name: string }`.

## 3. Data Model & Service Changes
### 3.1. Types (`src/types/article.ts` & `src/lib/supabase/types.ts`)
- Bổ sung `gallery?: string[]` vào interface `Article` và `CreatePlaceArticleInput` trong `src/types/article.ts`.
- Bổ sung `gallery?: string[] | null` vào `articles.Row`, `articles.Insert`, và `articles.Update` trong `src/lib/supabase/types.ts` (khớp với cột `gallery TEXT[] DEFAULT '{}'` đã có sẵn trong `supabase/schema.sql` và bảng `articles` trên Supabase).

### 3.2. Service (`src/services/articlesService.ts`)
- Trong `mapRowToArticle(row)`: ánh xạ `gallery: Array.isArray(row.gallery) ? row.gallery : []`.
- Trong `createPlaceArticle(input)`:
  - Lưu `gallery` vào đối tượng `newArticle` (cache `localStorage`) và `rowToInsert.gallery` khi chèn vào Supabase.
  - Tự động loại bỏ URL trùng lặp và đảm bảo `coverImage` luôn hợp lệ.

## 4. UI & User Flow
### 4.1. `CreatePlaceArticleModal.tsx` (Khối 2: Ảnh Bìa & Bộ Sưu Tập Ảnh)
- **Dropzone / Nút chọn nhiều ảnh từ máy**:
  - `<input type="file" accept="image/*" multiple />` hỗ trợ chọn nhiều ảnh hoặc kéo thả (Drag & Drop).
  - Hiển thị tiến trình trực tiếp khi đang xử lý nhiều ảnh: `"Đang nén WebP & tải lên (2/5)..."`.
- **Quản lý danh sách ảnh (Gallery + Cover selector)**:
  - Lưu danh sách ảnh đã upload (`uploadedImages` gồm `{ url, sizeKB, label }`) và danh sách `galleryUrls`.
  - Hiển thị lưới thumbnail (grid) gồm ảnh đã upload từ local và ảnh người dùng thêm:
    - Click vào ảnh hoặc nút **`★ Đặt làm ảnh bìa`** để gán làm `coverImage`.
    - Ảnh đang là `coverImage` có viền nổi bật `#E55067` và huy hiệu **`Ảnh bìa chính`**.
    - Nút **`✕`** để xóa ảnh khỏi bộ sưu tập (nếu xóa ảnh đang làm bìa, tự động chuyển ảnh bìa sang ảnh kế tiếp hoặc rỗng).
  - Giữ nguyên ô nhập `Đường dẫn ảnh bìa (URL)` (có thể nhập URL thủ công hoặc bấm `+ Thêm vào album`) và phần `Chọn nhanh ảnh sẵn có từ quán ăn`.
  - Khi gửi form (`handleSubmit`), truyền cả `coverImage` và `gallery` (bao gồm tất cả ảnh trong album, không trùng lặp).

### 4.2. `ArticleDetailContent.tsx` & `PlaceArticlesSection.tsx`
- **`ArticleDetailContent.tsx`**:
  - Nếu `article.gallery` có ảnh (đặc biệt khi có > 1 ảnh hoặc có ảnh khác `coverImage`), hiển thị phần **"Bộ Sưu Tập Ảnh (N)"** dạng lưới responsive (2-3 cột) phong cách Neo-brutalism, hỗ trợ click để xem ảnh phóng to (Lightbox modal có nút đóng `✕` và điều hướng trước/sau).
  - Vì `ArticleDetailContent` hiện là Server Component, tách Lightbox / Gallery client component riêng (`src/components/articles/ArticleGallery.tsx`) để giữ Server Component nhẹ nhàng.
- **`PlaceArticlesSection.tsx`**:
  - Hiển thị huy hiệu nhỏ `+N ảnh` trên thẻ bài viết nếu bài viết có nhiều ảnh trong `gallery`.

## 5. Error Handling & Edge Cases
- Báo lỗi rõ ràng nếu file không phải ảnh hoặc vượt quá giới hạn sau khi nén; nếu một ảnh trong lô bị lỗi vẫn tiếp tục xử lý các ảnh còn lại và hiển thị thông báo cụ thể.
- Chặn gửi form (`isSubmitting || isUploadingImages`) trong lúc đang nén/upload ảnh để tránh mất dữ liệu.
- Xác thực đăng nhập trước khi upload (vì `/api/upload` yêu cầu đăng nhập; nếu chưa đăng nhập hiển thị thông báo và mở AuthModal).

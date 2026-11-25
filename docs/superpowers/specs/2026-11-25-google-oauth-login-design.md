# Design Specification: Google OAuth Login for HYUN

## 1. Overview
Tích hợp tính năng đăng nhập và đăng ký bằng tài khoản Google (Google OAuth) vào ứng dụng HYUN thông qua Supabase Auth. Tính năng xuất hiện trong `AuthModal` ở cả hai chế độ "Đăng nhập" và "Đăng ký", đồng thời tự động đồng bộ hồ sơ người dùng (`profiles`) khi đăng nhập lần đầu.

## 2. User Experience & UI Design
### 2.1. Vị trí & Bố cục trong Modal
- Nằm dưới form submit email/password chính (`Đăng Nhập Ngay ➔` / `Tạo Tài Khoản ➔`) trong `AuthModal.tsx`.
- Ngăn cách bởi dải phân cách:
  - Đường kẻ mảnh `border-t border-[#1E293B]/15`.
  - Nhãn ở giữa: `Hoặc tiếp tục với` trên nền modal `#FFFDFC`.
- Nút bấm Google:
  - Thiết kế Neobrutalism đồng bộ: `rounded-2xl border-2 border-[#1E293B] bg-white py-2.5 px-4 text-xs font-black text-[#1E293B] shadow-[2.5px_2.5px_0px_#1E293B] hover:bg-[#FFF5EF] transition-all flex items-center justify-center gap-2.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none cursor-pointer w-full`.
  - Icon: SVG chính thức của Google với 4 màu (Đỏ, Xanh lam, Vàng, Xanh lá).
  - Nhãn: "Tiếp tục với Google".
  - Loading State: Khi người dùng nhấp vào nút, nút chuyển sang trạng thái disabled với spinner / thông báo "Đang kết nối Google...".

## 3. Architecture & Data Flow
### 3.1. AuthContext (`src/contexts/AuthContext.tsx`)
- Bổ sung phương thức `signInWithGoogle`:
  ```typescript
  signInWithGoogle: () => Promise<{ error: Error | null }>
  ```
- Triển khai bằng `supabase.auth.signInWithOAuth`:
  - `provider: 'google'`
  - `options.redirectTo`: `window.location.origin` (hoặc callback URL được định cấu hình)
  - `options.queryParams`: `{ access_type: 'offline', prompt: 'consent' }`
- Xử lý tạo và đồng bộ Profile khi đăng nhập OAuth:
  - Trong `onAuthStateChange` hoặc `fetchProfile`:
    - Nếu người dùng đăng nhập thành công nhưng bảng `public.profiles` chưa có bản ghi (do đăng nhập OAuth lần đầu), tự động upsert thông tin:
      - `id`: `user.id`
      - `display_name`: `user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || "Thực khách HYUN"`
      - `email`: `user.email`
      - `avatar_url`: `user.user_metadata?.avatar_url || user.user_metadata?.picture || "/img/profile-avatar.png"`

### 3.2. Error Handling
- Bắt lỗi khi popup bị chặn hoặc người dùng hủy xác thực.
- Hiển thị thông báo lỗi trực quan trên `AuthModal` thông qua `setErrorMsg`.

## 4. Verification & Testing
- Kiểm tra render nút Google trên tab Đăng nhập và Đăng ký.
- Kiểm tra chuyển hướng OAuth và hàm gọi Supabase client.
- Kiểm tra TypeScript compilation (`npm run build` hoặc type check).

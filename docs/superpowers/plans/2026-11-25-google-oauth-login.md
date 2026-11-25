# Google OAuth Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tích hợp tính năng đăng nhập bằng tài khoản Google (OAuth) thông qua Supabase Auth vào AuthModal của HYUN.

**Architecture:** Mở rộng AuthContext với phương thức `signInWithGoogle` sử dụng `supabase.auth.signInWithOAuth`, đồng thời xử lý tự động khởi tạo / upsert hồ sơ người dùng trong bảng `public.profiles` khi người dùng đăng nhập bằng Google lần đầu. Trong `AuthModal`, bổ sung dải phân cách "Hoặc tiếp tục với" và nút bấm Google với phong cách Neo-brutalism đồng bộ hệ thống.

**Tech Stack:** Next.js 15, React 19, Supabase JS v2, Tailwind CSS v4.

## Global Constraints
- Nút Google hiển thị ở cả 2 tab: Đăng nhập và Đăng ký.
- Phong cách nút Neo-brutalism: `border-2 border-[#1E293B] shadow-[2.5px_2.5px_0px_#1E293B]`.
- Giữ nguyên luồng đăng nhập email/mật khẩu hiện tại, không làm gián đoạn chức năng hiện có.

---

### Task 1: Mở rộng AuthContext với `signInWithGoogle` & Auto Profile Upsert

**Files:**
- Modify: `src/contexts/AuthContext.tsx`

**Interfaces:**
- Produces: `signInWithGoogle: () => Promise<{ error: Error | null }>` trong `AuthContextType`

- [ ] **Step 1: Thêm `signInWithGoogle` vào interface `AuthContextType`**
- [ ] **Step 2: Triển khai hàm `signInWithGoogle` trong `AuthProvider`**
  ```typescript
  const signInWithGoogle = async () => {
    try {
      const redirectUrl =
        typeof window !== "undefined" ? window.location.origin : undefined

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      })
      if (error) return { error }
      return { error: null }
    } catch (err) {
      return { error: err as Error }
    }
  }
  ```
- [ ] **Step 3: Cập nhật `onAuthStateChange` & `fetchProfile` để tự động tạo `profiles` nếu chưa có**
  Nếu `data` trả về null (PGRST116), upsert profile từ `user.user_metadata`.
- [ ] **Step 4: Xuất `signInWithGoogle` qua Provider value**
- [ ] **Step 5: Kiểm tra TypeScript compilation**

---

### Task 2: Thêm Divider và Nút "Tiếp tục với Google" vào AuthModal

**Files:**
- Modify: `src/components/auth/AuthModal.tsx`

**Interfaces:**
- Consumes: `signInWithGoogle` từ `useAuth()`

- [ ] **Step 1: Lấy `signInWithGoogle` từ `useAuth()` và khai báo state `isGoogleLoading`**
- [ ] **Step 2: Viết hàm `handleGoogleLogin` với error handling**
  ```typescript
  const handleGoogleLogin = async () => {
    setErrorMsg("")
    setIsGoogleLoading(true)
    const { error } = await signInWithGoogle()
    if (error) {
      setErrorMsg("Không thể kết nối với Google: " + error.message)
      setIsGoogleLoading(false)
    }
  }
  ```
- [ ] **Step 3: Thêm Divider ("Hoặc tiếp tục với") và Nút Google bên dưới thẻ `<form>`**
  Nút có icon Google SVG chính thức, phong cách `border-2 border-[#1E293B] shadow-[2.5px_2.5px_0px_#1E293B] hover:bg-[#FFF5EF]`.
- [ ] **Step 4: Xử lý trạng thái loading / disabled khi click**

---

### Task 3: Verification & Build Check

**Files:**
- Run build & update graphify

- [ ] **Step 1: Chạy `npx tsc --noEmit` hoặc `npm run build` để kiểm tra lỗi kiểu dữ liệu**
- [ ] **Step 2: Chạy `npm run graphify:update` theo quy tắc dự án**

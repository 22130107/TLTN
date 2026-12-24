# Quản trị HYUN

Mở `/admin` sau khi đăng nhập tài khoản HYUN. Người có quyền quản lý cũng thấy mục **Quản trị HYUN** trong menu tài khoản.

## Chỉ định quản trị viên đầu tiên

1. Đăng nhập vào tài khoản đã chọn. Trang `/admin` hiển thị mã tài khoản khi người dùng chưa có quyền. Có thể đối chiếu mã UUID trong Supabase Auth.
2. Đặt `HYUN_ADMIN_USER_IDS` trong `.env.local` bằng UUID đó. Nếu cần nhiều quản trị viên gốc, ngăn cách bằng dấu phẩy. Khi triển khai, cấu hình biến tương ứng trên máy chủ.
3. Nạp lại cấu hình Next.js và mở `/admin`. Vào **Người dùng** để cấp hoặc thu hồi vai trò cho tài khoản khác.

API dùng `SUPABASE_SERVICE_ROLE_KEY` ở máy chủ sau khi xác minh người gọi. Giữ cả hai biến trong môi trường máy chủ. Các vai trò được cấp từ giao diện lưu trong `app_metadata.hyun_role` của Supabase Auth. Gỡ một UUID khỏi danh sách gốc sẽ trả tài khoản về vai trò lưu trong Auth.

| Vai trò | Thao tác |
| --- | --- |
| Người dùng | Gửi góp ý và xem trả lời riêng ở `/feedback`, xem trả lời công khai dưới đánh giá tại trang quán |
| Người đóng góp | Xem, tạo, sửa địa điểm và danh mục |
| Quản trị viên | Quản lý toàn bộ các mục, chọn quán nổi bật và phân quyền cho tài khoản khác |

Không thể tự đổi quyền hoặc đổi quyền tài khoản gốc từ giao diện. Chỉ xóa danh mục trống. Khi xóa quán, máy chủ kiểm tra các lịch hẹn, bài viết, lượt lưu và đánh giá liên quan. Hủy lịch hẹn giữ lại bản ghi trong quản trị và hồ sơ.

## Cơ sở dữ liệu và kiểm thử

Với dự án mới, dùng `supabase/schema.sql`. Với dự án đã có schema cũ, áp dụng `supabase/migrations/20261223_admin_feedback.sql` một lần nếu chưa có hai bảng. Bảng `feedback` chỉ cho phép người gửi đọc góp ý của mình. Bảng `review_replies` cho phép đọc công khai. Cả hai bảng đều ghi qua API máy chủ.

Chạy `node --test test/admin.test.mjs` để kiểm tra phân quyền, kiểm tra đầu vào, liên kết dữ liệu và phân biệt câu trả lời công khai với góp ý riêng. Bài thử sử dụng dữ liệu giả lập.

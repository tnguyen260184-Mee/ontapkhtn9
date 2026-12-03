# Hướng dẫn sử dụng ứng dụng Ôn tập KHTN 9

Ứng dụng chạy hoàn toàn trong một file `index.html` duy nhất (đã nhúng sẵn 60 câu hỏi đề cương và hình ảnh minh họa). Có thể dùng ngay không cần mạng (trừ tải font/thư viện CDN lần đầu) hoặc kết nối Google Sheet để lưu bài làm học sinh và cập nhật đề thi trực tuyến.

---

## 1. Cách mở và chia sẻ ứng dụng

- **Mở trực tiếp trên máy:** Nháy đúp chuột vào file `index.html` để mở bằng trình duyệt (Chrome, Edge, Safari...). Có thể gửi trực tiếp file `index.html` này cho học sinh qua Zalo, Google Drive hoặc Classroom.
- **Đưa lên web tĩnh (khuyên dùng khi chia sẻ lớp):**
  - **GitHub Pages:** Tạo repository mới, tải `index.html` lên nhánh `main` (đặt tại thư mục gốc), vào **Settings → Pages → Deploy from a branch** để nhận đường dẫn công khai.
  - **Netlify:** Truy cập [app.netlify.com/drop](https://app.netlify.com/drop), kéo thả thư mục `app-on-tap-khtn9` (chứa `index.html`) vào là có ngay đường dẫn gửi học sinh.

---

## 2. Triển khai backend Google Sheet (`Code.gs`) trong 4 bước

Nếu giáo viên muốn tự động thu điểm, xem bài tự luận của học sinh trên Google Sheet và đẩy đề thi mới về máy học sinh:

1. **Tạo bảng tính & mở Apps Script:** Tạo một Google Sheet mới, vào menu **Tiện ích mở rộng (Extensions) → Apps Script**.
2. **Dán mã & đặt mã PIN:** Xóa toàn bộ code mặc định trong trình soạn thảo, dán toàn bộ nội dung file `Code.gs` vào, sửa dòng `var PIN = 'giaovien2026';` thành mã PIN riêng của bạn, rồi bấm **Lưu (Ctrl+S)**.
3. **Triển khai thành Ứng dụng web (Web App):** Bấm **Triển khai (Deploy) → Triển khai mới (New deployment)**, chọn loại **Ứng dụng web (Web app)**:
   - *Thực thi dưới danh nghĩa (Execute as):* **Tôi (Me)**
   - *Ai có quyền truy cập (Who has access):* **Bất kỳ ai (Anyone)**
4. **Cấp quyền & lấy URL:** Bấm **Triển khai**, đăng nhập và chọn *Nâng cao → Đi tới dự án (không an toàn) → Cho phép* để cấp quyền ghi Sheet, sau đó sao chép **URL ứng dụng web** (có dạng `https://script.google.com/macros/s/.../exec`).

> **Lưu ý khi chỉnh sửa `Code.gs` về sau:** Sau khi sửa code (ví dụ đổi PIN), phải vào **Triển khai → Quản lý bản triển khai → biểu tượng cây bút (Sửa) → Phiên bản: Phiên bản mới → Triển khai** thì thay đổi mới có hiệu lực.

---

## 3. Cách gắn `API_URL` vào ứng dụng

- **Cách 1 — Gắn cố định vào file `index.html` (khuyên dùng khi phát cho cả lớp):**
  1. Mở `index.html` bằng Notepad, VS Code hoặc trình soạn thảo bất kỳ.
  2. Tìm đoạn cấu hình ngay đầu thẻ `<script>`:
     ```js
     const KHTN9_CONFIG = {
       API_URL: "", // <-- Dán URL ứng dụng web Google Apps Script (.../exec) vào đây
       DEFAULT_LOCAL_PIN: "giaovien2026"
     };
     ```
  3. Dán URL `.../exec` vào giữa hai dấu ngoặc kép của `API_URL`, lưu file lại rồi gửi/upload lên GitHub Pages hoặc Netlify. Tất cả học sinh mở link sẽ tự động kết nối về Google Sheet của giáo viên.
- **Cách 2 — Dán trực tiếp trên giao diện (chỉ lưu trên trình duyệt đang dùng):**
  Vào mục **Giáo viên** (nhập PIN) → mở tab **Kết nối Google Sheet** (Cài đặt) → dán URL `.../exec` → lưu và kiểm tra kết nối.

---

## 4. Mã PIN giáo viên & cách đổi PIN

- **Mã PIN mặc định:** `giaovien2026` (dùng khi chưa kết nối Google Sheet, hoặc khi chưa sửa `Code.gs`).
- **Cách đổi PIN bảo mật:**
  - Nếu dùng kết nối Google Sheet: đổi giá trị `var PIN = 'giaovien2026';` trong `Code.gs` trên Apps Script thành mật khẩu mới, lưu lại và tạo **Phiên bản mới** trong *Quản lý bản triển khai*. Khi đăng nhập mục **Giáo viên**, hệ thống sẽ xác thực trực tiếp theo mã PIN mới trên Google Sheet.
  - Nếu chỉ dùng cục bộ (offline không gắn `API_URL`): có thể sửa `DEFAULT_LOCAL_PIN` trong `index.html` (hoặc `build/build_html.py` trước khi build lại).

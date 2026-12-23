# Moabom · 모아봄

Bảng học tập trực tuyến cho lớp học. Giáo viên tạo lớp và bảng, học sinh đăng bài viết, ảnh, video hoặc ghi âm, rồi đọc và góp ý cho nhau. *Moabom* (모아봄) gợi ý "gom lại để cùng xem".

**Tác giả** — Yana ([@yanacuti1121](https://github.com/yanacuti1121)) · Horonomos-laps

## Có gì trong Moabom

- **Lớp và bảng:** mỗi lớp có trang riêng. Bảng có dạng lưới hoặc cột, 4 ảnh nền, chia sẻ bằng link hoặc mã QR.
- **Tài khoản nội bộ:** giáo viên cấp tên đăng nhập và mật khẩu cho học sinh, không cần email.
- **Bài đăng:** mỗi bài kèm được một tệp ảnh, video hoặc ghi âm, tối đa 25 MB. Video và ghi âm lớn hơn được nén ngay trên máy người dùng, chất lượng có thể giảm.
- **Duyệt bài:** giáo viên duyệt hoặc nhắn học sinh sửa trước khi bài hiện. Bảng hiện bút danh, chỉ giáo viên thấy tên tài khoản.
- **8 ngôn ngữ:** Hàn (mặc định), Việt, Anh, Nga, Mông Cổ, Uzbek, Kazakh và Khmer.
- **Lưu trữ:** giáo viên tạo bảng tải được gói xem lại không cần mạng, hoặc lưu vào thư mục `moabom` trên máy.

Kết nối Google Drive và tự lưu trữ bảng cũ chưa có.

## Xem thử

Cần Node.js 22.13 trở lên, không phải cài thư viện.

```sh
cd moabom
npm run demo
```

Mở địa chỉ hiện trong cửa sổ lệnh rồi chọn vai giáo viên hoặc học sinh. Dữ liệu thử nằm trong thư mục tạm.

Cách chạy thật, đưa lên Vercel và máy chủ, sao lưu: xem [hướng dẫn trong thư mục moabom](moabom/README.md).

## Trong repo

| Đường dẫn | Nội dung |
|---|---|
| [`moabom/`](moabom/) | Ứng dụng Moabom |
| [`NHAC.md`](NHAC.md), `index.html`, `main.cpp` | Trình phát nhạc làm trước đây, chưa nằm trong Moabom |
| [`LICENSE.md`](LICENSE.md) | Thông báo bản quyền |

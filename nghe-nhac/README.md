# Nghe nhạc

Trang nghe nhạc cá nhân có đăng nhập. Cần Node.js 20.12 trở lên, không cần cài thêm gói nào.

```sh
npm run user -- anh
npm start
```

Lệnh đầu tạo tài khoản, hỏi mật khẩu rồi in **mã khôi phục**. Mã chỉ hiện một lần, hãy cất lại. Sau đó mở http://127.0.0.1:3000.

## Tài khoản

- Tài khoản nằm trong `data/users.json` trên chính máy chủ này. Tệp chỉ chứa mã băm scrypt, không có mật khẩu gốc.
- Tài khoản tạo đầu tiên là chủ trang, đọc được hộp thư hỗ trợ. Thêm người nghe bằng `npm run user -- <tên>`. Trang không cho tự đăng ký.
- Quên mật khẩu thì vào **Quên mật khẩu** và nhập mã khôi phục. Mỗi mã dùng một lần, dùng xong trang cấp mã mới.
- Mất cả mã thì chạy lại `npm run user -- <tên>` trên máy chủ.
- Đổi mật khẩu sẽ đăng xuất mọi máy khác.

## Hỗ trợ

Trang `/support` nhận tin mà không cần đăng nhập. Tin lưu ở `data/support.json`, chủ trang đọc trong **Tài khoản**, **Hộp thư hỗ trợ** rồi trả lời theo cách liên hệ người gửi để lại. Trang không gửi email.

## Nhạc

Bấm **Thêm nhạc** trên trang, hoặc chép tệp vào `music/` (có thể chia thư mục con). Đặt tên `Ca sĩ - Tên bài.mp3` để hiện đúng ca sĩ. Muốn xóa bài thì xóa tệp trong `music/`. Mỗi tệp tải lên tối đa 200 MB.

`music/` và `data/` không được đưa vào git.

## Biến môi trường

| Tên | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3000` | Cổng |
| `HOST` | `127.0.0.1` | Đặt `0.0.0.0` để máy khác trong mạng truy cập |
| `MUSIC_DIR` | `music` | Thư mục nhạc |
| `DATA_DIR` | `data` | Tài khoản và phiên đăng nhập |
| `SECURE` | tắt | Đặt `1` khi chạy sau HTTPS để cookie chỉ gửi qua HTTPS |
| `TRUST_PROXY` | tắt | Đặt `1` khi đứng sau đúng một reverse proxy, để giới hạn đăng nhập theo IP thật |

Máy chủ này chỉ nói HTTP. Đưa ra Internet thì phải đặt sau reverse proxy có HTTPS và giữ nguyên header `Host`, nếu không mật khẩu đi qua mạng dạng chữ thường.

## Kiểm thử

```sh
npm test
```

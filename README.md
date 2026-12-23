# Ánh Nắng Của Em ☀

Trình phát lời nhạc dành cho web và Terminal C++17. Bản thu **Ánh Nắng Của Anh** do Đức Phúc thể hiện, dài 4 phút 25 giây.

## Nghe trên web

Mở `index.html` bằng Chrome hoặc Safari. Chọn bản thu M4A trên máy, hoặc đặt sẵn `song.m4a` cùng thư mục rồi nhấn Phát. Ảnh nền đã nhúng trong trang. Tệp nhạc cá nhân không lưu trong repo.

- Bấm **Lời bài hát** để chọn câu. Lời đầu bắt đầu ở 0:31.
- Hai nút cạnh nút phát chuyển câu. Phím trái và phải tua 5 giây khi không chọn thanh trượt.
- Biểu tượng lấp lánh bật hoặc tắt chuyển động. Lời nhắn xuất hiện lúc 4:19 và ở lại sau khi nhạc dừng nếu tắt lặp.

## Terminal

Từ thư mục chứa cả hai tệp, chạy trên macOS hoặc Linux

```sh
c++ -std=c++17 -O2 -pthread main.cpp -o nang
./nang
```

macOS dùng afplay, Linux dùng ffplay. Chương trình tự chạy chữ im lặng nếu thiếu song.m4a. Dùng `./nang --demo` để xem nhanh và `./nang --check` để kiểm tra các mốc. Terminal tính giờ từ khi gọi trình phát nên có thể lệch nhẹ do độ trễ thiết bị.

## Sửa lời

Tìm `id="timing"` trong index.html. Mỗi dòng gồm giây bắt đầu, giây kết thúc rồi đến nội dung. Hai bản cùng đọc 56 cụm hát và 4 dòng lời nhắn có tiền tố @. Từng từ được phân bổ theo khoảng thời gian của cụm.

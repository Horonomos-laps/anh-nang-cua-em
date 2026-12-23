# Bảng truyện

Bảng dán bài kiểu Padlet cho lớp học. Thầy cô tạo lớp, tạo bảng trong lớp rồi gửi link hoặc mã QR, học sinh đăng nhập và đăng truyện bằng ngôn ngữ của mình. Không có thư viện phải cài, chỉ cần Node.js 22.13 trở lên.

## Xem thử

```sh
npm run demo
```

Trên máy Mac, bảng mẫu tự mở trong trình duyệt. Cửa sổ lệnh in sẵn một tài khoản giáo viên và một tài khoản học sinh. Bản này dùng thư mục tạm, bấm Control+C là mất dữ liệu.

## Chạy thật

```sh
npm run teacher -- hoa
npm start
```

Mở <http://localhost:3000> và đăng nhập.

## Hai loại tài khoản

| | Giáo viên | Học sinh |
|---|---|---|
| Tạo bằng | lệnh `npm run teacher -- <tên>` trên máy chủ | giáo viên, ở nút **Học sinh** trong trang lớp |
| Quên mật khẩu | chạy lại lệnh trên | giáo viên đặt lại |
| Làm được | tạo lớp và bảng, sửa và xóa mọi bài, quản lý học sinh | xem bảng của lớp mình, đăng bài, bình luận, thả tim, sửa và xóa bài của mình |

Không có tài khoản quản trị: mọi giáo viên có quyền như nhau trên mọi lớp và mọi học sinh. Người ngoài lớp không xem được bảng, trừ khi giáo viên bật cho xem bằng link. Mọi người thấy bút danh, riêng giáo viên thấy thêm tên tài khoản.

## Cài đặt

| Biến | Ý nghĩa |
|---|---|
| `PORT`, `HOST` | Mặc định `3000` và `127.0.0.1` |
| `DATA_DIR` | Nơi lưu dữ liệu, mặc định là `data/` |
| `SECURE=1` | Bật khi chạy qua HTTPS |
| `TRUST_PROXY=1` | Chỉ bật khi đứng sau proxy như Cloudflare Tunnel |

Với Cloudflare Tunnel chạy trên cùng máy, trỏ public hostname về `http://localhost:3000` và chạy `SECURE=1 TRUST_PROXY=1 npm start`.

## Cách hoạt động

- Mỗi lớp có trang riêng. Lưu trữ lớp cũ thì học sinh vẫn đọc được nhưng không đăng thêm được.
- Chép một bảng sang lớp khác chỉ chép cách bày, không chép bài của học sinh.
- Có tìm kiếm, trình chiếu, in và lưu PDF.
- Bài học sinh gửi hiện ngay cho mọi người xem được bảng. Trong **Cài đặt** của từng bảng có thể bật duyệt tay.
- Bình luận hiện ngay, kể cả ở bảng có duyệt tay. Tắt được cho từng bảng.
- Trên máy dùng chung, nhớ đăng xuất.
- Ảnh được thu nhỏ trên máy học sinh, và thông tin kèm ảnh như vị trí GPS bị bỏ.

## Dịch tự động

Nút **Dịch** trên bảng dịch mọi bài sang thứ tiếng người xem chọn, bản gốc luôn xem lại được. Có hai cách:

- **Không cài gì:** trình duyệt tự dịch trên máy người xem, bài không gửi đi đâu. Chỉ chạy ở trình duyệt có sẵn tính năng này, như Chrome trên máy tính, và không đủ mọi thứ tiếng.
- **Google Cloud Translation:** chạy trên mọi trình duyệt. Tạo khóa API chỉ cho phép Cloud Translation, rồi ghi vào tệp `.env` cạnh `package.json`:

```sh
TRANSLATE_KEY=khoa-cua-ban
```

Với cách này, **tên truyện và nội dung bài được gửi tới Google**, bút danh và tên tài khoản thì không. Mỗi bài chỉ dịch một lần cho mỗi thứ tiếng rồi lưu lại. Máy chủ dừng ở 450.000 ký tự mỗi tháng, đổi bằng `TRANSLATE_MONTHLY`. Bình luận và lời dẫn của bảng chưa được dịch.

## Sao lưu

Tắt máy chủ rồi chép cả thư mục `data/`.

## Kiểm thử

```sh
npm test
```

Mỗi người chọn chữ viết tay hoặc chữ thường ở nút **Aa**. Các phông Patrick Hand, Pangolin (chữ Kirin), Gaegu (chữ Hàn) và Nunito dùng giấy phép OFL (`public/fonts/LICENSE.txt`). `public/qrcode.js` là qrcode-generator 2.0.4 của Kazuhiko Arase, giấy phép MIT.

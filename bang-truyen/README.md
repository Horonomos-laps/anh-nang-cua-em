# Moabom · 모아봄

Bảng học tập theo lớp. Thầy cô tạo lớp và bảng, rồi gửi link hoặc mã QR để học sinh vào đăng bài, chia sẻ ảnh, video hoặc ghi âm và góp ý bằng chữ hoặc emoji. Giao diện mặc định là tiếng Hàn khi mở lần đầu. Người dùng có thể chọn tiếng Việt, Hàn, Anh, Nga, Mông Cổ, Uzbek, Kazakh hoặc Khmer. Cần Node.js 22.13 trở lên.

## Xem thử

```sh
npm run demo
```

Mở địa chỉ hiện trong cửa sổ lệnh. Chọn **Thử vai học sinh**, **Thử vai giáo viên** hoặc **Mở bảng mẫu**. Trên máy Mac, trang tự mở trong trình duyệt. Dữ liệu mẫu lưu ở thư mục tạm đến khi tắt chương trình. Các nút thử vai chỉ hoạt động với `npm run demo` trên chính máy đó.

## Chạy thật

```sh
npm run teacher -- hoa
npm start
```

Mở <http://localhost:3000> và đăng nhập.

Tài khoản dùng tên đăng nhập và mật khẩu nội bộ. Giáo viên vào trang lớp, chọn **Học sinh** rồi **Thêm học sinh** để cấp tài khoản. Giáo viên chuyển mật khẩu riêng cho từng học sinh. Học sinh đổi mật khẩu trong **Cài đặt** sau khi vào được.

## Vercel và máy chủ Ubuntu

1. Trên Ubuntu, đặt `DATA_DIR` trỏ đến thư mục dữ liệu bền vững trước khi chạy cả `npm run teacher -- <tên>` lẫn `npm start`. Ứng dụng lưu tài khoản, bảng, bài đăng, ảnh, video, ghi âm và bình luận trong SQLite tại thư mục này.
2. Đưa dịch vụ Node lên một địa chỉ HTTPS mà Vercel truy cập được, qua proxy hoặc tunnel đã có trên Ubuntu. Chạy ứng dụng với `SECURE=1` và `PUBLIC_ORIGIN` là địa chỉ mà học sinh mở, ví dụ `https://hoc-sd.vercel.app`.
3. Trong Vercel, chọn **Root Directory** là `bang-truyen`. Thêm biến dự án `SD_BACKEND_ORIGIN` với địa chỉ HTTPS của backend. Dùng địa chỉ gốc, ví dụ `https://api.example.org`, bỏ dấu gạch chéo cuối. Tệp `vercel.json` phục vụ giao diện từ `public/` và chuyển yêu cầu API và tệp đính kèm về Ubuntu.
4. Sau khi triển khai, kiểm tra qua tên miền Vercel bằng tài khoản thử. Tạo lớp, mở bảng riêng bằng tài khoản học sinh, thử tải tệp 25 MB qua proxy và mở bảng trên hai thiết bị để kiểm tra cập nhật.

Khi đổi tên miền chính, cập nhật `PUBLIC_ORIGIN`. Dùng cùng một tên miền Vercel để đăng nhập và chia sẻ bảng.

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
| `PUBLIC_ORIGIN` | Địa chỉ HTTPS của giao diện Vercel nếu khác địa chỉ Ubuntu |
| `TRUST_PROXY=1` | Chỉ bật khi đứng sau proxy như Cloudflare Tunnel |

Với Cloudflare Tunnel chạy trên cùng máy, trỏ public hostname về `http://localhost:3000` và chạy `SECURE=1 TRUST_PROXY=1 npm start`.

## Cách hoạt động

- Mỗi lớp có trang riêng. Lưu trữ lớp cũ thì học sinh vẫn đọc được nhưng không đăng thêm được.
- Chép một bảng sang lớp khác chỉ chép cách bày, không chép bài của học sinh.
- Có tìm kiếm, trình chiếu, in và lưu PDF.
- Thư viện cá nhân có bảng gần đây, bảng tự tạo, bảng được chia sẻ, yêu thích và thư mục. Giáo viên có thể dùng mẫu và khôi phục bảng đã chuyển vào thùng rác.
- Cài đặt có hồ sơ, mật khẩu, ngôn ngữ, trợ năng, thống kê hoạt động và thông báo trong ứng dụng.
- Giáo viên chọn dạng lưới hoặc cột khi tạo bảng và có thể đổi nền ngay trên bảng sang Góc sổ tay, Hoa anh đào, Đồi trong sương hoặc Biển chiều. Bảng mới mặc định chỉ thành viên trong lớp xem được và cần giáo viên duyệt bài trước khi hiện.
- Trong **Chờ duyệt**, giáo viên chọn **Duyệt** hoặc **Yêu cầu sửa**. Lời nhắn riêng hiện cho học sinh đã gửi. Học sinh mở **Bài của em**, sửa rồi gửi lại để duyệt.
- Bình luận hiện ngay, kể cả ở bảng có duyệt tay. Tắt được cho từng bảng.
- Trên máy dùng chung, nhớ đăng xuất.
- Mỗi bài nhận một tệp tối đa 25 MB. Ứng dụng nhận các ảnh mà trình duyệt đọc được, chẳng hạn JPEG, PNG, WebP, GIF và AVIF. Ảnh được thu nhỏ thành JPEG và bỏ thông tin như vị trí GPS. GIF chỉ giữ một khung hình.
- Video nhận MP4, M4V, MOV và WebM. Ghi âm nhận MP3, M4A, AAC, WAV, Ogg, Opus và FLAC. Video và ghi âm trên 25 MB được nén ngay trên máy người dùng, hình và tiếng có thể kém rõ hơn. Video càng dài càng mờ: khoảng 10 phút trở xuống còn dễ xem, trên khoảng 31 phút thì không nén được. Việc nén cần trình duyệt có WebCodecs, ví dụ Chrome hoặc Edge mới. Tệp MP4, MOV và M4A nhỏ hơn giữ nguyên chất lượng và được bỏ thông tin kèm theo như vị trí GPS. Nếu không bỏ được, trang báo cho người gửi biết. Nếu trình duyệt không phát được codec, người xem có thể tải tệp xuống.

## Dịch tự động

Tám ngôn ngữ giao diện dùng bản dịch lưu trong ứng dụng. Đổi ngôn ngữ ở **Cài đặt** hoặc nút hình quả địa cầu. Dịch nội dung bài là tùy chọn riêng. Bản demo dùng tính năng dịch trên máy nếu trình duyệt hỗ trợ. Khi chạy thật có hai cách:

- **Không cài gì:** trình duyệt tự dịch trên máy người xem, bài không gửi đi đâu. Chỉ chạy ở trình duyệt có sẵn tính năng này, như Chrome trên máy tính, và không đủ mọi thứ tiếng.
- **Google Cloud Translation:** chạy trên mọi trình duyệt. Tạo khóa API chỉ cho phép Cloud Translation, rồi ghi vào tệp `.env` cạnh `package.json`:

```sh
TRANSLATE_KEY=khoa-cua-ban
```

Với cách này, **tên truyện và nội dung bài được gửi tới Google**, bút danh và tên tài khoản thì không. Mỗi bài chỉ dịch một lần cho mỗi thứ tiếng rồi lưu lại. Máy chủ dừng ở 450.000 ký tự mỗi tháng, đổi bằng `TRANSLATE_MONTHLY`. Bình luận và lời dẫn của bảng chưa được dịch.

## Sao lưu

Khi máy chủ đang chạy, chụp một bản sao nhất quán rồi sao lưu tệp đó. Đừng chép thẳng `bang.sqlite` lúc đang chạy.

```sh
DATA_DIR=<thư mục dữ liệu> npm run snapshot -- <tệp đích chưa có>
```

Tệp đích chứa toàn bộ tài khoản và bài của học sinh, chỉ người chạy lệnh đọc được. Khi máy chủ đã tắt, có thể chép cả thư mục `data/`.

## Lưu trữ bảng

Sau khi đồng ý lưu trữ, giáo viên tạo bảng tải được gói ZIP để xem lại. Giải nén rồi mở trang HTML bên trong là thấy bảng, không cần mạng. Gói còn có danh sách bài mở bằng Excel, thư mục riêng cho từng bài và mã SHA-256 để kiểm tra tệp. Gói chỉ ghi bút danh, không ghi tên tài khoản hay tên gốc của tệp. Trên Chrome và Edge máy tính, giáo viên có thể chọn **Lưu vào thư mục moabom** để ghi thẳng vào máy. Trang đọc lại và đối chiếu từng tệp. Bước này chưa xóa gì trên máy chủ. Tên thư mục và tệp có tiếng Việt, Hàn và Anh. Các ngôn ngữ khác dùng tiếng Anh. Muốn có PDF, mở trang HTML rồi in ra PDF.

Giao diện thông báo nhắc giáo viên tạo bảng từ ngày 53 không có thay đổi. Sau khi giáo viên đồng ý, bản mẫu cho tải một tệp SQLite chỉ chứa dữ liệu bảng đã duyệt. Với kho thử nghiệm `ARCHIVE_DIR`, giáo viên có thể xác nhận thêm một lần để chuyển bảng sang chế độ chỉ đọc. Ứng dụng xác minh bản sao khớp và hiện thông báo khi kho thiếu tệp. Khi chưa có kho, dữ liệu được giữ trên máy chủ.

OAuth Google Workspace, tệp PDF tạo sẵn, lịch tác vụ, email, chuyển dữ liệu tự động và chính sách Restic thuộc phần tích hợp máy chủ. Bản thử dùng SQLite để kiểm tra luồng xác nhận và đọc lại. Các trang SQLite đã giải phóng có thể được tái sử dụng. Kích thước tệp SQLite cần được xử lý riêng ở bước vận hành.

## Kiểm thử

```sh
npm test
```

Mỗi người chọn chữ viết tay hoặc chữ thường ở nút **Aa**. Các phông Patrick Hand, Pangolin (chữ Kirin), Gaegu (chữ Hàn) và Nunito dùng giấy phép OFL (`public/fonts/LICENSE.txt`). `public/qrcode.js` là qrcode-generator 2.0.4 của Kazuhiko Arase, giấy phép MIT. `public/mediabunny.js` là Mediabunny 1.66.8 của Vanilagy, giữ nguyên từ gói npm, giấy phép MPL-2.0 (`public/mediabunny-LICENSE.txt`), mã nguồn tại <https://github.com/Vanilagy/mediabunny>.

# Trang truyện học sinh

Bản thử trên WordPress. Học sinh gửi truyện bằng ngôn ngữ của mình, thầy cô duyệt rồi truyện mới lên trang. Cần Docker có Compose.

## Chạy thử

```sh
cp .env.example .env
```

Điền `ADMIN_PASSWORD` và `DB_PASSWORD` trong `.env`, rồi chạy

```sh
docker compose up -d
docker compose run --rm cli sh /truyen/cai-dat.sh
```

Mở http://localhost:8080. Trang quản trị ở http://localhost:8080/wp-admin.

## Tạo tài khoản

Trang không cho tự đăng ký. Chép `hoc-sinh.mau.csv` thành `hoc-sinh.csv`, sửa danh sách rồi chạy

```sh
docker compose run --rm cli wp user import-csv /truyen/hoc-sinh.csv
```

`role` là `hoc_sinh` hoặc `thay_co`. Email có thể để trống, khi đó học sinh quên mật khẩu thì quản trị đặt lại trong **Users**. Tệp chứa mật khẩu gốc nên xóa ngay sau khi nhập. `hoc-sinh.csv` không được đưa vào git.

## Cách hoạt động

1. Học sinh đăng nhập, bấm **Gửi truyện**, chọn ngôn ngữ và nguồn của truyện.
2. Thầy cô vào **Truyện** trong trang quản trị, đọc rồi bấm đăng, hoặc viết lời nhắn và chọn **Trả lại cho học sinh sửa**.
3. Truyện đã đăng có nút **Dịch truyện này**. Bản dịch cũng phải qua duyệt và tự liên kết với bản gốc.
4. Học sinh rút truyện của mình lúc nào cũng được. Thầy cô khôi phục được trong thùng rác trong 30 ngày.

Trang công khai chỉ hiện bút danh. Tài khoản thật chỉ thầy cô và quản trị thấy.

## Ngôn ngữ

- Ngôn ngữ của truyện: quản trị thêm trong **Truyện, Ngôn ngữ**. Slug phải là mã ngôn ngữ, ví dụ `th` cho tiếng Thái.
- Chữ trên giao diện: có tiếng Việt, Anh, Hàn trong `plugin/truyen-hoc-sinh/chuoi.php`. Thêm một khối cùng khóa để có thêm ngôn ngữ.

## Đưa lên tên miền bằng Cloudflare Tunnel

1. Trong Cloudflare, tạo một tunnel kiểu Cloudflared và chép token.
2. Thêm public hostname cho tunnel: tên miền của bạn, loại `HTTP`, địa chỉ `web:80`.
3. **Trước khi bật**, tạo một ứng dụng Cloudflare Access cho tên miền đó, chỉ cho email của người dùng thử. Bỏ lớp này khi trường đồng ý mở trang.
4. Trong `.env`, đặt `SITE_URL=https://ten-mien-cua-ban` và `TUNNEL_TOKEN`, rồi chạy

```sh
docker compose --profile tunnel up -d
docker compose run --rm cli sh /truyen/cai-dat.sh
```

Đừng nhập `hoc-sinh.mau.csv` trên trang thật, vì mật khẩu trong đó ai xem repo cũng biết.

## Trước khi mở cho học sinh

- Chạy qua HTTPS, xem phần trên.
- Hỏi trường về sự đồng ý của phụ huynh và thời gian lưu dữ liệu. Viết trang chính sách riêng tư trong **Settings, Privacy**.
- Có người đọc được từng ngôn ngữ để duyệt.
- Bản thử xin công cụ tìm kiếm bỏ qua trang. Đổi trong **Settings, Reading** khi cần.
- Đặt lịch sao lưu và cập nhật.

Sao lưu truyện và tài khoản

```sh
docker compose exec -T db sh -c 'mariadb-dump -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" wordpress' > sao-luu.sql
```

Ảnh nằm trong volume `site`, cần sao lưu riêng. `docker compose down` giữ dữ liệu, thêm `-v` sẽ **xóa hết**.

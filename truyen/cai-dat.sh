#!/bin/sh
# Cài lần đầu: docker compose run --rm cli sh /truyen/cai-dat.sh
# Chạy lại không làm mất truyện hay tài khoản.
set -eu
until [ -f wp-config.php ] && [ -f wp-includes/version.php ]; do sleep 1; done
if ! wp core is-installed 2>/dev/null; then
  printf '%s\n' "$ADMIN_PASSWORD" | wp core install --url="$SITE_URL" --title="$SITE_TITLE" \
    --admin_user="$ADMIN_USER" --admin_email="$ADMIN_EMAIL" --prompt=admin_password --skip-email >/dev/null
  wp post delete 1 2 --force >/dev/null 2>&1 || true
  # Trang thử: xin công cụ tìm kiếm bỏ qua, không cho người lạ tự đăng ký.
  wp option update blog_public 0
  wp option update users_can_register 0
  # Ảnh đại diện Gravatar gửi mã băm email ra ngoài.
  wp option update show_avatars 0
  wp option update timezone_string "${TZ_NAME:-Asia/Seoul}"
fi
# Đổi SITE_URL trong .env rồi chạy lại là đổi được địa chỉ trang.
wp option update home "$SITE_URL" >/dev/null
wp option update siteurl "$SITE_URL" >/dev/null
wp rewrite structure '/%postname%/' >/dev/null
wp plugin activate truyen-hoc-sinh
wp theme activate ke-truyen
wp rewrite flush
# Gói ngôn ngữ cho trang đăng nhập và quản trị. Không có mạng thì bỏ qua.
wp language core install vi ko_KR || echo 'Chưa tải được gói ngôn ngữ, trang quản trị sẽ là tiếng Anh.'
echo "Xong. Mở $SITE_URL"

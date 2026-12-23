<?php
// WordPress mặc định để lộ tên tài khoản của người viết ở nhiều chỗ. Với học sinh thì phải đóng hết.
defined('ABSPATH') || exit;

// Trang tác giả và ?author=1. Chạy trước redirect_canonical (ưu tiên 10), vốn đổi số thành tên đăng nhập.
add_action('template_redirect', function (): void {
    if (!is_author() && !isset($_GET['author'])) return;
    global $wp_query;
    $wp_query->set_404();
    status_header(404);
    remove_action('template_redirect', 'redirect_canonical');
}, 1);
add_filter('rest_endpoints', function (array $endpoints): array {
    if (current_user_can('list_users')) return $endpoints;
    return array_filter($endpoints, fn($route) => !str_starts_with($route, '/wp/v2/users'), ARRAY_FILTER_USE_KEY);
});
add_filter('wp_sitemaps_add_provider', fn($provider, $name) => $name === 'users' ? false : $provider, 10, 2);
add_filter('the_author', fn($name) => !is_admin() && get_post_type() === THS_TYPE ? ths_pen_name(get_the_ID()) : $name);
add_filter('oembed_response_data', function (array $data, WP_Post $post): array {
    if ($post->post_type === THS_TYPE) $data['author_name'] = ths_pen_name($post->ID);
    unset($data['author_url']);
    return $data;
}, 10, 2);

// Báo lỗi đăng nhập như nhau, để không dò được tên nào có thật.
add_filter('login_errors', function ($message) {
    global $errors;
    $codes = $errors instanceof WP_Error ? $errors->get_error_codes() : [];
    return array_intersect($codes, ['invalid_username', 'incorrect_password', 'invalid_email', 'invalidcombo'])
        ? 'Tên đăng nhập hoặc mật khẩu không đúng. Incorrect username or password. 아이디 또는 비밀번호가 올바르지 않습니다.' : $message;
});

add_filter('xmlrpc_enabled', '__return_false');
add_filter('comments_open', '__return_false');
add_filter('pings_open', '__return_false');
remove_action('wp_head', 'wp_generator');

// Chặn dò mật khẩu: 10 lần sai trong 15 phút cho mỗi cặp địa chỉ và tên đăng nhập.
// Không khóa theo địa chỉ, vì cả trường thường ra mạng bằng chung một IP.
// CF-Connecting-IP tin được vì cổng web chỉ mở trên máy này, bên ngoài phải đi qua Cloudflare.
function ths_login_key(string $name): string {
    $ip = $_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['REMOTE_ADDR'] ?? '';
    return 'ths_sai_' . md5($ip . '|' . mb_strtolower(trim($name)));
}
add_filter('authenticate', function ($user, $name) {
    if (!$name || (int) get_transient(ths_login_key($name)) < 10) return $user;
    return new WP_Error('ths_khoa', 'Sai quá nhiều lần. Đợi 15 phút. Too many attempts, wait 15 minutes. 15분 뒤에 다시 시도해 주세요.');
}, 99, 2);
add_action('wp_login_failed', function ($name): void {
    $key = ths_login_key((string) $name);
    $count = (int) get_transient($key);
    if ($count < 10) set_transient($key, $count + 1, 15 * MINUTE_IN_SECONDS);
});
add_action('wp_login', function ($name): void { delete_transient(ths_login_key($name)); });

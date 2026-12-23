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

<?php
defined('ABSPATH') || exit;

add_action('after_setup_theme', function (): void {
    add_theme_support('title-tag');
    add_theme_support('post-thumbnails', ['truyen']);
    add_theme_support('html5', ['search-form', 'style', 'script']);
});
add_action('wp_enqueue_scripts', function (): void {
    wp_enqueue_style('ke-truyen', get_stylesheet_uri(), [], filemtime(get_stylesheet_directory() . '/style.css'));
});
add_action('admin_notices', function (): void {
    if (!defined('THS_TYPE')) echo '<div class="notice notice-error"><p>Theme Kệ truyện cần bật plugin Truyện học sinh.</p></div>';
});
if (!defined('THS_TYPE')) return;

// Trang chủ là kệ truyện: mọi ngôn ngữ, lọc bằng ?tieng=ko, tìm bằng ?s=.
function kt_filter(): string {
    $code = $_GET['tieng'] ?? '';
    return is_string($code) && isset(ths_languages()[$code]) ? $code : '';
}
add_action('pre_get_posts', function (WP_Query $query): void {
    if (is_admin() || !$query->is_main_query() || !($query->is_home() || $query->is_search())) return;
    $query->set('post_type', THS_TYPE);
    $query->set('posts_per_page', 20);
    if ($code = kt_filter()) $query->set('tax_query', [['taxonomy' => THS_LANG, 'field' => 'slug', 'terms' => $code]]);
});
add_filter('language_attributes', fn($text) => is_admin() ? $text : 'lang="' . esc_attr(ths_ui()) . '"');
add_filter('document_title_parts', function (array $parts): array {
    if (is_page('gui-truyen')) $parts['title'] = ths_t('write');
    if (is_page('truyen-cua-toi')) $parts['title'] = ths_t('mine');
    if (is_404()) $parts['title'] = ths_t('missing');
    return $parts;
});

function kt_opening(WP_Post $post): string {
    $text = ths_decode(wp_strip_all_tags($post->post_content, true));
    return mb_strlen($text) > 220 ? mb_substr($text, 0, 220) . '…' : $text;
}

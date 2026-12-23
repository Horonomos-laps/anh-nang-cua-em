<?php
/**
 * Plugin Name: Truyện học sinh
 * Description: Học sinh gửi truyện bằng nhiều ngôn ngữ, thầy cô duyệt rồi mới đăng.
 * Version: 0.1.0
 * Requires at least: 6.5
 * Requires PHP: 8.1
 * License: GPL-2.0-or-later
 */

defined('ABSPATH') || exit;

const THS_TYPE = 'truyen';
const THS_LANG = 'ngon_ngu';
const THS_MAX_PENDING = 5;
const THS_MAX_LENGTH = 30000;

require __DIR__ . '/chuoi.php';
require __DIR__ . '/gui-truyen.php';
require __DIR__ . '/duyet-truyen.php';
require __DIR__ . '/rieng-tu.php';

function ths_register(): void {
    // Không mở REST cho truyện: dữ liệu REST có thể lộ tài khoản người gửi.
    register_post_type(THS_TYPE, [
        'labels' => [
            'name' => 'Truyện', 'singular_name' => 'Truyện', 'edit_item' => 'Duyệt truyện',
            'add_new_item' => 'Thêm truyện', 'search_items' => 'Tìm truyện', 'not_found' => 'Chưa có truyện nào',
        ],
        'public' => true,
        'show_in_rest' => false,
        'menu_icon' => 'dashicons-book',
        'menu_position' => 4,
        'supports' => ['title', 'editor', 'thumbnail', 'author'],
        'capability_type' => ['truyen', 'cac_truyen'],
        'map_meta_cap' => true,
        'rewrite' => ['slug' => 'truyen'],
    ]);
    register_taxonomy(THS_LANG, THS_TYPE, [
        'labels' => ['name' => 'Ngôn ngữ', 'singular_name' => 'Ngôn ngữ', 'add_new_item' => 'Thêm ngôn ngữ'],
        'public' => true,
        'publicly_queryable' => false,
        'show_in_rest' => false,
        'show_admin_column' => true,
        'meta_box_cb' => false,
        'query_var' => false,
        'rewrite' => false,
        'capabilities' => [
            'manage_terms' => 'manage_options', 'edit_terms' => 'manage_options',
            'delete_terms' => 'manage_options', 'assign_terms' => 'edit_cac_truyen',
        ],
    ]);
}
add_action('init', 'ths_register');

register_activation_hook(__FILE__, function (): void {
    ths_register();
    $caps = array_values(array_unique(array_diff((array) get_post_type_object(THS_TYPE)->cap,
        ['read', 'edit_truyen', 'read_truyen', 'delete_truyen'])));
    foreach ($caps as $cap) get_role('administrator')->add_cap($cap);
    remove_role('hoc_sinh');
    remove_role('thay_co');
    add_role('hoc_sinh', 'Học sinh', ['read' => true]);
    add_role('thay_co', 'Thầy cô', array_fill_keys([...$caps, 'read', 'upload_files'], true));

    // Slug là mã ngôn ngữ BCP 47, dùng cho thuộc tính lang của trang.
    $languages = ['vi' => 'Tiếng Việt', 'en' => 'English', 'ko' => '한국어', 'zh' => '中文', 'ja' => '日本語', 'ru' => 'Русский'];
    if (!get_terms(['taxonomy' => THS_LANG, 'hide_empty' => false]))
        foreach ($languages as $code => $name) wp_insert_term($name, THS_LANG, ['slug' => $code]);

    foreach (['gui-truyen' => 'Gửi truyện', 'truyen-cua-toi' => 'Truyện của tôi'] as $slug => $title)
        if (!get_page_by_path($slug))
            wp_insert_post(['post_type' => 'page', 'post_status' => 'publish', 'post_name' => $slug, 'post_title' => $title]);
    flush_rewrite_rules();
});
register_deactivation_hook(__FILE__, 'flush_rewrite_rules');

function ths_languages(): array {
    $terms = get_terms(['taxonomy' => THS_LANG, 'hide_empty' => false, 'orderby' => 'term_id']);
    return is_wp_error($terms) ? [] : array_column($terms, 'name', 'slug');
}
function ths_language(int $id): string {
    $terms = get_the_terms($id, THS_LANG);
    return $terms && !is_wp_error($terms) ? $terms[0]->slug : '';
}
function ths_pen_name(int $id): string {
    return (string) get_post_meta($id, '_but_danh', true) ?: ths_t('anonymous');
}

// Bản gốc và mọi bản dịch đã đăng, theo mã ngôn ngữ. Bản dịch luôn trỏ về bản gốc đầu tiên.
function ths_versions(int $id): array {
    $root = (int) get_post_meta($id, '_dich_tu', true) ?: $id;
    $posts = get_posts([
        'post_type' => THS_TYPE, 'post_status' => 'publish', 'numberposts' => 50, 'order' => 'ASC',
        'meta_key' => '_dich_tu', 'meta_value' => $root,
    ]);
    $original = get_post($root);
    if ($original && $original->post_type === THS_TYPE && $original->post_status === 'publish') array_unshift($posts, $original);
    return $posts;
}

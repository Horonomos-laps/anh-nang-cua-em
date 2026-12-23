<?php
// Học sinh gửi, sửa và rút truyện. Mọi đường đều kết thúc ở trạng thái chờ duyệt.
defined('ABSPATH') || exit;

const THS_ORIGINS = ['own', 'folk', 'open'];

function ths_own_story(int $id): ?WP_Post {
    $post = $id ? get_post($id) : null;
    return $post && $post->post_type === THS_TYPE && (int) $post->post_author === get_current_user_id() ? $post : null;
}

// Trạng thái của biểu mẫu, theme đọc để vẽ lại sau khi có lỗi.
function ths_form(?array $set = null): array {
    static $form = ['id' => 0, 'title' => '', 'language' => '', 'pen' => '', 'body' => '', 'origin' => '', 'source' => '', 'from' => 0, 'errors' => []];
    if ($set) $form = array_merge($form, $set);
    return $form;
}

function ths_text(string $key, bool $multiline = false): string {
    $raw = $_POST[$key] ?? '';
    if (!is_string($raw)) return '';
    $raw = wp_unslash($raw);
    if (!$multiline) return trim(sanitize_text_field($raw));
    // Giữ nguyên chữ học sinh gõ, kể cả "<3" hay "100%". Nơi hiển thị sẽ mã hóa HTML.
    $raw = str_replace("\r", '', str_replace("\r\n", "\n", wp_check_invalid_utf8($raw)));
    return trim((string) preg_replace('/(?![\n\t\x{200C}\x{200D}])\p{C}/u', '', $raw));
}

function ths_encode(string $text): string {
    return htmlspecialchars($text, ENT_QUOTES, 'UTF-8');
}
// Chạy trước do_shortcode (ưu tiên 11), để "[...]" trong truyện vẫn là chữ.
add_filter('the_content', fn($html) => get_post_type() === THS_TYPE ? str_replace('[', '&#91;', $html) : $html, 10);
function ths_decode(string $html): string {
    return html_entity_decode($html, ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

function ths_source_story(int $id): int {
    $post = $id ? get_post($id) : null;
    if (!$post || $post->post_type !== THS_TYPE || $post->post_status !== 'publish') return 0;
    return (int) get_post_meta($id, '_dich_tu', true) ?: $id;
}

function ths_submit(): void {
    $id = absint($_POST['id'] ?? 0);
    $old = ths_own_story($id);
    // Truyện đã đăng chỉ thầy cô sửa được, nếu không bài đã duyệt có thể bị đổi nội dung.
    if ($id && (!$old || !in_array($old->post_status, ['pending', 'draft'], true))) wp_die(ths_t('missing'), '', 403);

    $data = [
        'id' => $id, 'title' => ths_text('title'), 'language' => ths_text('language'), 'pen' => ths_text('pen'),
        'body' => ths_text('body', true), 'origin' => ths_text('origin'), 'source' => ths_text('source'),
        'from' => $old ? (int) get_post_meta($id, '_dich_tu', true) : ths_source_story(absint($_POST['from'] ?? 0)),
    ];
    $length = mb_strlen($data['body']);
    $pending = get_posts(['post_type' => THS_TYPE, 'post_status' => 'pending', 'author' => get_current_user_id(), 'fields' => 'ids', 'numberposts' => THS_MAX_PENDING + 1, 'exclude' => $id ? [$id] : []]);
    $checks = [
        'e_expired' => !wp_verify_nonce(ths_text('nonce'), 'ths_gui'),
        'e_title' => $data['title'] === '' || mb_strlen($data['title']) > 150,
        'e_language' => !isset(ths_languages()[$data['language']]),
        'e_same' => $data['from'] && ths_language($data['from']) === $data['language'],
        'e_pen' => $data['pen'] === '' || mb_strlen($data['pen']) > 40,
        'e_body' => $length < 20 || $length > THS_MAX_LENGTH,
        'e_origin' => !in_array($data['origin'], THS_ORIGINS, true),
        'e_source' => $data['origin'] === 'open' && $data['source'] === '',
        'e_agree' => empty($_POST['agree']),
        'e_limit' => count($pending) >= THS_MAX_PENDING,
    ];
    if ($errors = array_keys(array_filter($checks))) {
        status_header(400);
        ths_form($data + ['errors' => $errors]);
        return;
    }
    $saved = wp_insert_post(wp_slash([
        'ID' => $id, 'post_type' => THS_TYPE, 'post_status' => 'pending', 'post_author' => get_current_user_id(),
        'post_title' => $data['title'], 'post_content' => ths_encode($data['body']),
        'meta_input' => [
            '_but_danh' => $data['pen'], '_nguon' => $data['origin'],
            '_nguon_ghi_chu' => mb_substr($data['source'], 0, 500), '_dich_tu' => $data['from'],
        ],
    ]), true);
    if (is_wp_error($saved)) wp_die($saved);
    wp_set_object_terms($saved, $data['language'], THS_LANG);
    wp_safe_redirect(add_query_arg('xong', 'sent', home_url('/truyen-cua-toi/')));
    exit;
}

add_action('template_redirect', function (): void {
    if (!is_page(['gui-truyen', 'truyen-cua-toi'])) return;
    nocache_headers();
    if (!is_user_logged_in()) {
        $back = is_page('gui-truyen') && !empty($_GET['dich']) ? add_query_arg('dich', absint($_GET['dich']), get_permalink()) : get_permalink();
        wp_safe_redirect(wp_login_url($back));
        exit;
    }
    $post = $_SERVER['REQUEST_METHOD'] === 'POST';
    if (is_page('gui-truyen')) {
        if ($post) { ths_submit(); return; }
        if ($story = ths_own_story(absint($_GET['sua'] ?? 0))) {
            if (!in_array($story->post_status, ['pending', 'draft'], true)) return;
            ths_form([
                'id' => $story->ID, 'title' => $story->post_title, 'language' => ths_language($story->ID), 'pen' => ths_pen_name($story->ID),
                'body' => ths_decode(wp_strip_all_tags($story->post_content)), 'origin' => get_post_meta($story->ID, '_nguon', true),
                'source' => get_post_meta($story->ID, '_nguon_ghi_chu', true), 'from' => (int) get_post_meta($story->ID, '_dich_tu', true),
            ]);
        } else ths_form(['from' => ths_source_story(absint($_GET['dich'] ?? 0))]);
        return;
    }
    if ($post && ($story = ths_own_story(absint($_POST['id'] ?? 0))) && wp_verify_nonce(ths_text('nonce'), 'ths_rut_' . $story->ID)) {
        wp_trash_post($story->ID);
        wp_safe_redirect(add_query_arg('xong', 'withdrawn', get_permalink()));
        exit;
    }
});

// Học sinh không cần trang quản trị. admin-ajax vẫn mở vì WordPress dùng nội bộ.
add_action('admin_init', function (): void {
    if (wp_doing_ajax() || current_user_can('edit_cac_truyen')) return;
    wp_safe_redirect(home_url('/truyen-cua-toi/'));
    exit;
});
add_filter('show_admin_bar', fn($show) => $show && current_user_can('edit_cac_truyen'));
// Đăng nhập xong: thầy cô vào danh sách chờ duyệt, học sinh vào truyện của mình.
add_filter('login_redirect', function ($to, $asked, $user) {
    if (!$user instanceof WP_User || $user->has_cap('manage_options')) return $to;
    $teacher = $user->has_cap('edit_cac_truyen');
    if ($asked && $asked !== admin_url() && ($teacher || !str_starts_with($asked, admin_url()))) return $to;
    return $teacher ? admin_url('edit.php?post_status=pending&post_type=' . THS_TYPE) : home_url('/truyen-cua-toi/');
}, 10, 3);

<?php
// Phần thầy cô duyệt truyện trong trang quản trị.
defined('ABSPATH') || exit;

const THS_ORIGIN_LABELS = ['own' => 'Tự viết', 'folk' => 'Truyện dân gian kể lại', 'open' => 'Của người khác, có giấy phép'];

add_action('add_meta_boxes_' . THS_TYPE, function (): void {
    add_meta_box('ths_duyet', 'Thông tin học sinh gửi', 'ths_review_box', THS_TYPE, 'normal', 'high');
});

function ths_review_box(WP_Post $post): void {
    $meta = fn($key) => (string) get_post_meta($post->ID, $key, true);
    $from = (int) $meta('_dich_tu');
    $account = get_userdata((int) $post->post_author);
    wp_nonce_field('ths_duyet', 'ths_duyet_nonce');
    ?>
    <p><strong>Tài khoản gửi:</strong> <?= esc_html($account ? "$account->display_name ($account->user_login)" : 'đã xóa') ?>. Chỉ thầy cô thấy dòng này.</p>
    <?php if ($from): ?><p><strong>Bản dịch của:</strong> <a href="<?= esc_url((string) get_edit_post_link($from)) ?>"><?= esc_html(get_the_title($from)) ?></a></p><?php endif ?>
    <p><strong>Nguồn:</strong> <?= esc_html(THS_ORIGIN_LABELS[$meta('_nguon')] ?? 'Chưa rõ') ?><?= $meta('_nguon_ghi_chu') ? ': ' . esc_html($meta('_nguon_ghi_chu')) : '' ?></p>
    <p><label>Bút danh hiện trên trang<br><input class="regular-text" name="ths_but_danh" maxlength="40" value="<?= esc_attr($meta('_but_danh')) ?>"></label></p>
    <p><label>Ngôn ngữ<br><select name="ths_ngon_ngu">
        <?php foreach (ths_languages() as $code => $name): ?><option value="<?= esc_attr($code) ?>" <?php selected($code, ths_language($post->ID)) ?>><?= esc_html($name) ?></option><?php endforeach ?>
    </select></label></p>
    <p><label>Lời nhắn cho học sinh<br><textarea class="large-text" rows="3" name="ths_nhan_xet"><?= esc_textarea($meta('_nhan_xet')) ?></textarea></label></p>
    <p><label><input type="checkbox" name="ths_tra_lai" value="1"> Trả lại cho học sinh sửa (bấm nút lưu hoặc đăng để thực hiện)</label></p>
    <?php
}

function ths_reviewing(int $id): bool {
    return isset($_POST['ths_duyet_nonce']) && wp_verify_nonce(sanitize_key($_POST['ths_duyet_nonce']), 'ths_duyet')
        && (int) ($_POST['post_ID'] ?? 0) === $id && current_user_can('edit_post', $id);
}
// "Trả lại" luôn thắng nút Đăng, để bấm nhầm nút không làm truyện lên trang.
add_filter('wp_insert_post_data', function (array $data, array $post): array {
    if ($data['post_type'] === THS_TYPE && !empty($_POST['ths_tra_lai']) && ths_reviewing((int) ($post['ID'] ?? 0))) $data['post_status'] = 'draft';
    return $data;
}, 10, 2);
add_action('save_post_' . THS_TYPE, function (int $id): void {
    if (wp_is_post_revision($id) || wp_is_post_autosave($id) || !ths_reviewing($id)) return;
    update_post_meta($id, '_but_danh', wp_slash(mb_substr(ths_text('ths_but_danh'), 0, 40)));
    update_post_meta($id, '_nhan_xet', wp_slash(ths_text('ths_nhan_xet', true)));
    $language = ths_text('ths_ngon_ngu');
    if (isset(ths_languages()[$language])) wp_set_object_terms($id, $language, THS_LANG);
});

add_action('admin_menu', function (): void {
    global $menu;
    $count = (int) (wp_count_posts(THS_TYPE)->pending ?? 0);
    if (!$count) return;
    foreach ($menu as &$item)
        if ($item[2] === 'edit.php?post_type=' . THS_TYPE) $item[0] .= " <span class=\"awaiting-mod\">$count</span>";
}, 99);

// Trình soạn thảo hay biến "[gallery]" thành khung ảnh và tự tách đoạn. Truyện là chữ thuần nên tắt đi.
add_filter('tiny_mce_plugins', fn($plugins) => get_post_type() === THS_TYPE ? array_diff($plugins, ['wpview', 'wpgallery']) : $plugins);

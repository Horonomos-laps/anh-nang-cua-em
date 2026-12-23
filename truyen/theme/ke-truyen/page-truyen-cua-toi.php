<?php get_header();
$done = $_GET['xong'] ?? '';
$stories = get_posts(['post_type' => THS_TYPE, 'author' => get_current_user_id(), 'post_status' => ['pending', 'draft', 'publish'], 'numberposts' => 200]); ?>
<div class="narrow">
<h1><?= esc_html(ths_t('mine')) ?></h1>
<?php if (in_array($done, ['sent', 'withdrawn'], true)): ?><p class="notice" role="status"><?= esc_html(ths_t($done)) ?></p><?php endif ?>
<?php if (!$stories): ?><p class="notice"><?= esc_html(ths_t('none')) ?></p><?php endif ?>
<ul class="mine">
<?php foreach ($stories as $s): $note = (string) get_post_meta($s->ID, '_nhan_xet', true) ?>
<li><h2 lang="<?= esc_attr(ths_language($s->ID)) ?>" dir="auto"><?= esc_html($s->post_title) ?></h2>
<p class="about"><?= esc_html(ths_t("s_$s->post_status")) ?></p>
<?php if ($note): ?><p class="notice"><strong><?= esc_html(ths_t('feedback')) ?>:</strong> <?= esc_html($note) ?></p><?php endif ?>
<div class="actions">
<?php if ($s->post_status === 'publish'): ?><a href="<?= esc_url(get_permalink($s)) ?>"><?= esc_html(ths_t('read')) ?></a>
<?php else: ?><a href="<?= esc_url(add_query_arg('sua', $s->ID, home_url('/gui-truyen/'))) ?>"><?= esc_html(ths_t('edit')) ?></a><?php endif ?>
<form method="post" onsubmit="return confirm(this.dataset.ask)" data-ask="<?= esc_attr(ths_t('withdraw_ask')) ?>">
<input type="hidden" name="id" value="<?= (int) $s->ID ?>"><input type="hidden" name="nonce" value="<?= esc_attr(wp_create_nonce("ths_rut_$s->ID")) ?>">
<button class="plain"><?= esc_html(ths_t('withdraw')) ?></button></form>
</div></li>
<?php endforeach ?>
</ul></div>
<?php get_footer();

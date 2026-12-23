<?php get_header(); $f = ths_form(); ?>
<div class="narrow">
<h1><?= esc_html(ths_t('write')) ?></h1>
<?php if ($f['from']): ?><p class="notice"><?= esc_html(ths_t('translating', get_post($f['from'])->post_title ?? '')) ?></p><?php endif ?>
<?php if ($f['errors']): ?><div class="errors" role="alert"><ul><?php foreach ($f['errors'] as $e): ?><li><?= esc_html(ths_t($e)) ?></li><?php endforeach ?></ul></div><?php endif ?>
<form class="form" method="post" action="<?= esc_url(home_url('/gui-truyen/')) ?>">
<input type="hidden" name="nonce" value="<?= esc_attr(wp_create_nonce('ths_gui')) ?>">
<input type="hidden" name="id" value="<?= (int) $f['id'] ?>">
<input type="hidden" name="from" value="<?= (int) $f['from'] ?>">
<label><?= esc_html(ths_t('language')) ?><select name="language" required>
<option value=""><?= esc_html(ths_t('choose')) ?></option>
<?php foreach (ths_languages() as $code => $name): ?><option value="<?= esc_attr($code) ?>" lang="<?= esc_attr($code) ?>" <?php selected($code, $f['language']) ?>><?= esc_html($name) ?></option><?php endforeach ?>
</select></label>
<label><?= esc_html(ths_t('title')) ?><input name="title" dir="auto" maxlength="150" required value="<?= esc_attr($f['title']) ?>"></label>
<label><?= esc_html(ths_t('body')) ?><textarea name="body" dir="auto" minlength="20" maxlength="30000" required><?= esc_textarea($f['body']) ?></textarea></label>
<label><?= esc_html(ths_t('pen')) ?><input name="pen" dir="auto" maxlength="40" autocomplete="off" required value="<?= esc_attr($f['pen']) ?>"><small><?= esc_html(ths_t('pen_help')) ?></small></label>
<fieldset><legend><?= esc_html(ths_t('origin')) ?></legend>
<?php foreach (THS_ORIGINS as $o): ?><label class="choice"><input type="radio" name="origin" value="<?= $o ?>" required <?php checked($o, $f['origin']) ?>><?= esc_html(ths_t("o_$o")) ?></label><?php endforeach ?>
</fieldset>
<label><?= esc_html(ths_t('source')) ?><input name="source" maxlength="500" value="<?= esc_attr($f['source']) ?>"><small><?= esc_html(ths_t('source_help')) ?></small></label>
<label class="choice"><input type="checkbox" name="agree" value="1" required><?= esc_html(ths_t('agree')) ?></label>
<button class="button"><?= esc_html(ths_t('send')) ?></button>
</form>
</div>
<?php get_footer();

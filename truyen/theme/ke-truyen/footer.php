</main>
<footer class="wrap foot">
<span><?= esc_html(ths_t('interface')) ?></span>
<?php foreach (THS_STRINGS as $code => $strings): ?>
<a href="<?= esc_url(add_query_arg('ui', $code)) ?>" lang="<?= esc_attr($code) ?>" <?= $code === ths_ui() ? 'aria-current="true"' : '' ?>><?= esc_html($strings['_name']) ?></a>
<?php endforeach ?>
<?php the_privacy_policy_link() ?>
</footer>
<?php wp_footer() ?>
</body>
</html>

<?php get_header(); the_post(); $id = get_the_ID(); $code = ths_language($id); $languages = ths_languages();
$source = (string) get_post_meta($id, '_nguon_ghi_chu', true); ?>
<article class="story">
<h1 lang="<?= esc_attr($code) ?>" dir="auto"><?php the_title() ?></h1>
<p class="about"><?= esc_html(ths_t('by', ths_pen_name($id))) ?><br><span lang="<?= esc_attr($code) ?>"><?= esc_html($languages[$code] ?? '') ?></span><?= $source ? '<br>' . esc_html(ths_t('source') . ': ' . $source) : '' ?></p>
<?php the_post_thumbnail('large') ?>
<div class="text" lang="<?= esc_attr($code) ?>" dir="auto"><?php the_content() ?></div>
<nav class="versions">
<?php $others = array_filter(ths_versions($id), fn($p) => $p->ID !== $id);
if ($others): ?><span><?= esc_html(ths_t('also')) ?></span><?php endif;
foreach ($others as $other): $c = ths_language($other->ID) ?>
<a href="<?= esc_url(get_permalink($other)) ?>" lang="<?= esc_attr($c) ?>"><?= esc_html($languages[$c] ?? get_the_title($other)) ?></a>
<?php endforeach ?>
<a href="<?= esc_url(add_query_arg('dich', $id, home_url('/gui-truyen/'))) ?>"><?= esc_html(ths_t('translate')) ?></a>
</nav>
</article>
<?php get_footer();

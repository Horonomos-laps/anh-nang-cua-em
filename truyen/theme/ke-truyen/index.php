<?php get_header(); $filter = kt_filter(); $languages = ths_languages(); ?>
<h1 class="intro"><?= esc_html(ths_t('intro')) ?></h1>
<div class="tools">
<nav class="filter" aria-label="<?= esc_attr(ths_t('filter')) ?>">
<a href="<?= esc_url(home_url('/')) ?>" <?= $filter ? '' : 'aria-current="page"' ?>><?= esc_html(ths_t('all')) ?></a>
<?php foreach ($languages as $code => $name): ?>
<a href="<?= esc_url(add_query_arg('tieng', $code, home_url('/'))) ?>" lang="<?= esc_attr($code) ?>" <?= $filter === $code ? 'aria-current="page"' : '' ?>><?= esc_html($name) ?></a>
<?php endforeach ?>
</nav>
<form action="<?= esc_url(home_url('/')) ?>" role="search">
<?php if ($filter): ?><input type="hidden" name="tieng" value="<?= esc_attr($filter) ?>"><?php endif ?>
<input type="search" name="s" value="<?= esc_attr(get_search_query(false)) ?>" placeholder="<?= esc_attr(ths_t('search')) ?>" aria-label="<?= esc_attr(ths_t('search')) ?>">
</form>
</div>
<?php if (have_posts()): ?>
<ul class="stories">
<?php while (have_posts()): the_post(); $code = ths_language(get_the_ID()); ?>
<li><a href="<?php the_permalink() ?>">
<div lang="<?= esc_attr($code) ?>" dir="auto"><h2><?php the_title() ?></h2><p class="opening"><?= esc_html(kt_opening(get_post())) ?></p></div>
<p class="about"><span lang="<?= esc_attr($code) ?>"><?= esc_html($languages[$code] ?? '') ?></span><br><?= esc_html(ths_t('by', ths_pen_name(get_the_ID()))) ?></p>
</a></li>
<?php endwhile ?>
</ul>
<nav class="pages"><?php previous_posts_link(esc_html(ths_t('newer'))); next_posts_link(esc_html(ths_t('older'))) ?></nav>
<?php else: ?><p class="empty"><?= esc_html(ths_t('empty')) ?></p><?php endif;
get_footer();

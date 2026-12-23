<?php get_header(); the_post(); ?>
<article class="story"><h1><?php the_title() ?></h1><div class="text"><?php the_content() ?></div></article>
<?php get_footer();

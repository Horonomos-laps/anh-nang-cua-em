<!doctype html>
<html <?php language_attributes() ?>>
<head>
<meta charset="<?php bloginfo('charset') ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head() ?>
</head>
<body <?php body_class() ?>>
<?php wp_body_open() ?>
<a class="skip" href="#noi-dung"><?= esc_html(ths_t('skip')) ?></a>
<header class="wrap top">
<a class="name" href="<?= esc_url(home_url('/')) ?>"><?php bloginfo('name') ?></a>
<?php if (is_user_logged_in()): ?>
<a href="<?= esc_url(home_url('/truyen-cua-toi/')) ?>"><?= esc_html(ths_t('mine')) ?></a>
<a href="<?= esc_url(wp_logout_url(home_url('/'))) ?>"><?= esc_html(ths_t('logout')) ?></a>
<?php else: ?>
<a href="<?= esc_url(wp_login_url()) ?>"><?= esc_html(ths_t('login')) ?></a>
<?php endif ?>
<a class="button" href="<?= esc_url(home_url('/gui-truyen/')) ?>"><?= esc_html(ths_t('write')) ?></a>
</header>
<main id="noi-dung" class="wrap">

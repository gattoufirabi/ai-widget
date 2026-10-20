<?php
/**
 * Loads the chat widget (embed.js from the chat-ui server) on every front-end page.
 *
 * Language: the signed-in user's own WordPress language (data-lang), else the visitor's browser
 * languages, else the site's language (data-default-lang), else English. embed.js keeps the first one
 * the widget supports (French, English, Arabic). The browser part is decided in the browser, so
 * pages stay cacheable; data-lang is only printed for signed-in users, whose pages caches skip.
 */

defined( 'ABSPATH' ) || exit;

class AI_Website_Assistant_Widget {
	const HANDLE = 'ai-website-assistant-embed';

	public static function init(): void {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
		add_filter( 'script_loader_tag', array( __CLASS__, 'add_attributes' ), 10, 2 );
	}

	public static function enqueue(): void {
		$chat_url = AI_Website_Assistant_Options::chat_url();
		/**
		 * Filters whether the chat widget is shown on the current page.
		 *
		 * @param bool $show True when enabled in AI Website Assistant > Connection.
		 */
		$show = apply_filters( 'ai_website_assistant_show_widget', (bool) AI_Website_Assistant_Options::get( 'widget_enabled' ) );
		if ( ! $show || '' === $chat_url || is_feed() || is_embed() ) {
			return;
		}
		wp_enqueue_script(
			self::HANDLE,
			$chat_url . '/embed.js',
			array(),
			null, // served by the chat host, which versions it itself
			array(
				'in_footer' => true,
				'strategy'  => 'defer',
			)
		);
	}

	/** The widget's settings travel as data-* attributes on its script tag. */
	public static function add_attributes( string $tag, string $handle ): string {
		if ( self::HANDLE !== $handle ) {
			return $tag;
		}
		$attributes = array(
			'data-position'     => 'left' === AI_Website_Assistant_Options::get( 'position' ) ? 'left' : 'right',
			'data-default-lang' => self::language_code( get_locale() ),
		);
		$user_lang = self::user_language();
		if ( $user_lang ) {
			$attributes['data-lang'] = $user_lang;
		}
		$html = '';
		foreach ( $attributes as $name => $value ) {
			$html .= sprintf( ' %s="%s"', $name, esc_attr( $value ) );
		}
		return preg_replace( '/<script\b/', '<script' . $html, $tag, 1 );
	}

	/** The signed-in user's own language, only if they chose one (empty = "Site Default"). */
	public static function user_language(): string {
		if ( ! is_user_logged_in() ) {
			return '';
		}
		$locale = (string) get_user_meta( get_current_user_id(), 'locale', true );
		return '' === $locale ? '' : self::language_code( $locale );
	}

	/** "fr_FR" → "fr", "en_US" → "en". */
	public static function language_code( string $locale ): string {
		return strtolower( substr( $locale, 0, 2 ) );
	}
}

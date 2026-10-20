<?php
/**
 * Plugin options: where the backend and the chat widget run, and the widget's display.
 *
 * The API token can also be set in wp-config.php (preferred: it then never sits in the database):
 *   define( 'AI_WEBSITE_ASSISTANT_API_TOKEN', '...' );   // = ADMIN_API_TOKEN in the backend's .env
 *   define( 'AI_WEBSITE_ASSISTANT_BACKEND_URL', 'http://127.0.0.1:8000' );
 */

defined( 'ABSPATH' ) || exit;

class AI_Website_Assistant_Options {
	const OPTION       = 'ai_website_assistant';
	const TOKEN_OPTION = 'ai_website_assistant_api_token';

	public static function defaults(): array {
		return array(
			'backend_url'    => 'http://127.0.0.1:8000',
			'chat_url'       => 'http://localhost:3001',
			'widget_enabled' => true,
			'position'       => 'right',
		);
	}

	public static function all(): array {
		$saved = get_option( self::OPTION, array() );
		return array_merge( self::defaults(), is_array( $saved ) ? $saved : array() );
	}

	public static function get( string $key ) {
		return self::all()[ $key ] ?? null;
	}

	public static function backend_url(): string {
		$url = defined( 'AI_WEBSITE_ASSISTANT_BACKEND_URL' ) ? AI_WEBSITE_ASSISTANT_BACKEND_URL : self::get( 'backend_url' );
		return untrailingslashit( (string) $url );
	}

	public static function chat_url(): string {
		return untrailingslashit( (string) self::get( 'chat_url' ) );
	}

	public static function api_token(): string {
		if ( defined( 'AI_WEBSITE_ASSISTANT_API_TOKEN' ) ) {
			return (string) AI_WEBSITE_ASSISTANT_API_TOKEN;
		}
		return (string) get_option( self::TOKEN_OPTION, '' );
	}

	/** "constant" | "option" | "" : where the token comes from (the token itself is never shown). */
	public static function token_source(): string {
		if ( defined( 'AI_WEBSITE_ASSISTANT_API_TOKEN' ) ) {
			return 'constant';
		}
		return '' !== self::api_token() ? 'option' : '';
	}

	public static function is_configured(): bool {
		return '' !== self::backend_url() && strlen( self::api_token() ) >= 32;
	}

	public static function save( array $values ): void {
		update_option( self::OPTION, array_merge( self::all(), $values ) );
	}

	public static function save_token( string $token ): void {
		if ( '' === $token ) {
			delete_option( self::TOKEN_OPTION );
		} else {
			update_option( self::TOKEN_OPTION, $token, false ); // not autoloaded: only read by admin requests
		}
	}
}

<?php
/**
 * REST route for the plugin's admin pages: /wp-json/ai-website-assistant/v1/admin?path=<admin API path>
 *
 * WordPress checks the user (manage_options + the REST nonce), then forwards the call to the backend's
 * /admin/<path> with the API token. Only the admin API paths the pages use are allowed (never login).
 */

defined( 'ABSPATH' ) || exit;

class AI_Website_Assistant_Rest_Proxy {
	const NAMESPACE_ = 'ai-website-assistant/v1';

	// Admin API paths the WordPress pages may call (see backend/API.md).
	const ALLOWED_PATHS = '#^(stats|conversations|settings|settings/draft-rules|site|site/crawl|documents|documents/reindex|documents/.+|models|models/test|models/available|models/key-source|models/keys/(anthropic|openai|openai_compatible))$#';

	// Operations that can take minutes (whole-site crawl, re-indexing every PDF, an AI draft of the rules).
	const SLOW_PATHS = array( 'site/crawl', 'documents/reindex', 'settings/draft-rules' );

	public static function init(): void {
		add_action( 'rest_api_init', array( __CLASS__, 'register' ) );
	}

	public static function register(): void {
		register_rest_route(
			self::NAMESPACE_,
			'/admin',
			array(
				'methods'             => array( 'GET', 'POST', 'PUT', 'DELETE' ),
				'callback'            => array( __CLASS__, 'forward' ),
				'permission_callback' => static function () {
					return current_user_can( 'manage_options' );
				},
				'args'                => array(
					'path' => array(
						'type'     => 'string',
						'required' => true,
					),
				),
			)
		);
	}

	public static function forward( WP_REST_Request $request ) {
		$path = trim( (string) $request->get_param( 'path' ), '/' );
		if ( str_contains( $path, '..' ) || ! preg_match( self::ALLOWED_PATHS, $path ) ) {
			return new WP_Error( 'aiwa_forbidden_path', __( 'This assistant API path is not available.', 'ai-website-assistant' ), array( 'status' => 400 ) );
		}

		// Query parameters for the backend: everything except our own and WordPress's (_locale, _wpnonce...).
		$query = array();
		foreach ( $request->get_query_params() as $key => $value ) {
			if ( 'path' !== $key && '_' !== substr( (string) $key, 0, 1 ) && is_scalar( $value ) ) {
				$query[ $key ] = (string) $value;
			}
		}

		$method  = $request->get_method();
		$body    = null;
		$headers = array();
		$files   = $request->get_file_params();
		if ( ! empty( $files['file']['tmp_name'] ) ) {
			$upload = self::multipart( $files['file'] );
			if ( is_wp_error( $upload ) ) {
				return $upload;
			}
			list( $body, $headers['Content-Type'] ) = $upload;
		} elseif ( in_array( $method, array( 'POST', 'PUT' ), true ) ) {
			$body                    = $request->get_body();
			$headers['Content-Type'] = 'application/json';
		}

		$slow = in_array( $path, self::SLOW_PATHS, true );
		if ( $slow && function_exists( 'set_time_limit' ) ) {
			set_time_limit( 0 ); // a crawl can take several minutes
		}
		$result = AI_Website_Assistant_Backend::request( $method, $path, $query, $body, $headers, $slow ? 1200 : 120 );
		if ( is_wp_error( $result ) ) {
			return $result;
		}
		return new WP_REST_Response( $result['data'], $result['status'] );
	}

	/** Re-encode an uploaded PDF as multipart/form-data for the backend. */
	private static function multipart( array $file ) {
		if ( ! empty( $file['error'] ) || ! is_uploaded_file( $file['tmp_name'] ) ) {
			return new WP_Error( 'aiwa_upload_failed', __( 'The upload failed. Check the file size limits of PHP and WordPress.', 'ai-website-assistant' ), array( 'status' => 400 ) );
		}
		$boundary = 'aiwa' . wp_generate_password( 24, false );
		$name     = str_replace( array( '"', "\r", "\n", '\\' ), '', wp_basename( (string) $file['name'] ) );
		$body     = "--{$boundary}\r\n"
			. "Content-Disposition: form-data; name=\"file\"; filename=\"{$name}\"\r\n"
			. "Content-Type: application/pdf\r\n\r\n"
			. file_get_contents( $file['tmp_name'] ) // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local upload
			. "\r\n--{$boundary}--\r\n";
		return array( $body, "multipart/form-data; boundary={$boundary}" );
	}
}

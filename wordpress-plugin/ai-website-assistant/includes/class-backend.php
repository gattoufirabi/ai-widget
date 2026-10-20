<?php
/**
 * Server-side calls to the AI Website Assistant backend's admin API (/admin/*), with the API token.
 * Browsers never see the token or the backend's address.
 */

defined( 'ABSPATH' ) || exit;

class AI_Website_Assistant_Backend {
	/**
	 * @param string      $path    Admin API path after /admin/, e.g. "stats" or "documents/a.pdf/text".
	 * @param array       $query   Query parameters.
	 * @param string|null $body    Raw request body.
	 * @param array       $headers Extra headers (Content-Type...).
	 * @return array|WP_Error ['status' => int, 'data' => mixed]
	 */
	public static function request( string $method, string $path, array $query = array(), ?string $body = null, array $headers = array(), int $timeout = 60 ) {
		if ( ! AI_Website_Assistant_Options::is_configured() ) {
			return new WP_Error(
				'aiwa_not_configured',
				__( 'The assistant backend is not configured: set its address and API token in AI Website Assistant > Connection.', 'ai-website-assistant' ),
				array( 'status' => 503 )
			);
		}
		$segments = array_map( 'rawurlencode', explode( '/', $path ) );
		$url      = AI_Website_Assistant_Options::backend_url() . '/admin/' . implode( '/', $segments );
		if ( $query ) {
			$url .= '?' . http_build_query( $query, '', '&', PHP_QUERY_RFC3986 );
		}
		$response = wp_remote_request(
			$url,
			array(
				'method'      => $method,
				'timeout'     => $timeout,
				'redirection' => 0,
				'headers'     => array_merge(
					array(
						'Authorization' => 'Bearer ' . AI_Website_Assistant_Options::api_token(),
						'Accept'        => 'application/json',
					),
					$headers
				),
				'body'        => $body,
			)
		);
		if ( is_wp_error( $response ) ) {
			return new WP_Error(
				'aiwa_backend_unreachable',
				/* translators: %s: error message */
				sprintf( __( 'The assistant backend could not be reached: %s', 'ai-website-assistant' ), $response->get_error_message() ),
				array( 'status' => 502 )
			);
		}
		$raw  = wp_remote_retrieve_body( $response );
		$data = json_decode( $raw, true );
		return array(
			'status' => (int) wp_remote_retrieve_response_code( $response ),
			'data'   => ( null === $data && '' !== $raw ) ? array( 'detail' => wp_strip_all_tags( substr( $raw, 0, 500 ) ) ) : $data,
		);
	}

	/**
	 * Whether the address answers like the assistant's admin API and accepts the token, for the Connection page.
	 * Uses /admin/stats, which works both on the backend itself and through the admin panel (/api).
	 */
	public static function check(): array {
		$result = self::request( 'GET', 'stats', array( 'days' => 1 ), null, array(), 10 );
		if ( is_wp_error( $result ) ) {
			return array( 'ok' => false, 'message' => $result->get_error_message() );
		}
		if ( 401 === $result['status'] ) {
			return array( 'ok' => false, 'message' => __( 'The backend rejected the API token: it must equal ADMIN_API_TOKEN in the backend\'s .env (at least 32 characters).', 'ai-website-assistant' ) );
		}
		$data = $result['data'];
		if ( 200 !== $result['status'] || ! is_array( $data ) || ! isset( $data['models'], $data['index'] ) ) {
			return array(
				'ok'      => false,
				'message' => is_array( $data ) && isset( $data['detail'] ) && is_string( $data['detail'] )
					/* translators: 1: HTTP status, 2: error message */
					? sprintf( __( 'The assistant answered %1$d: %2$s', 'ai-website-assistant' ), $result['status'], $data['detail'] )
					: __( 'This address does not answer like the assistant backend.', 'ai-website-assistant' ),
			);
		}
		return array( 'ok' => true, 'stats' => $data );
	}
}

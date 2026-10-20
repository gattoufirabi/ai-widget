<?php
/**
 * WordPress admin menu "AI Website Assistant": Overview, Documents, Website, Conversations, Settings
 * (React pages in build/, talking to the backend through the REST proxy) and Connection (this file).
 */

defined( 'ABSPATH' ) || exit;

class AI_Website_Assistant_Admin {
	const CAPABILITY = 'manage_options';
	const SLUG       = 'ai-website-assistant';

	/** Page slug suffix => [menu title, page title]. */
	private static function pages(): array {
		return array(
			''              => array( __( 'Overview', 'ai-website-assistant' ), __( 'Assistant overview', 'ai-website-assistant' ) ),
			'documents'     => array( __( 'Documents', 'ai-website-assistant' ), __( 'Documents', 'ai-website-assistant' ) ),
			'website'       => array( __( 'Website', 'ai-website-assistant' ), __( 'Website index', 'ai-website-assistant' ) ),
			'conversations' => array( __( 'Conversations', 'ai-website-assistant' ), __( 'Conversations', 'ai-website-assistant' ) ),
			'settings'      => array( __( 'Settings', 'ai-website-assistant' ), __( 'Assistant settings', 'ai-website-assistant' ) ),
		);
	}

	public static function init(): void {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
		add_action( 'admin_post_ai_website_assistant_connection', array( __CLASS__, 'save_connection' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( AI_WEBSITE_ASSISTANT_FILE ), array( __CLASS__, 'action_links' ) );
	}

	public static function menu(): void {
		add_menu_page(
			__( 'AI Website Assistant', 'ai-website-assistant' ),
			__( 'AI Website Assistant', 'ai-website-assistant' ),
			self::CAPABILITY,
			self::SLUG,
			array( __CLASS__, 'render_app' ),
			'dashicons-format-chat',
			58
		);
		foreach ( self::pages() as $page => $titles ) {
			add_submenu_page( self::SLUG, $titles[1], $titles[0], self::CAPABILITY, self::slug( $page ), array( __CLASS__, 'render_app' ) );
		}
		add_submenu_page( self::SLUG, __( 'Connection', 'ai-website-assistant' ), __( 'Connection', 'ai-website-assistant' ), self::CAPABILITY, self::slug( 'connection' ), array( __CLASS__, 'render_connection' ) );
	}

	private static function slug( string $page ): string {
		return '' === $page ? self::SLUG : self::SLUG . '-' . $page;
	}

	/** The React page for the current admin screen ("" = overview), or null on other screens. */
	private static function current_page(): ?string {
		$screen = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only
		foreach ( array_keys( self::pages() ) as $page ) {
			if ( self::slug( $page ) === $screen ) {
				return $page;
			}
		}
		return null;
	}

	public static function enqueue(): void {
		$page = self::current_page();
		if ( null === $page ) {
			return;
		}
		$asset_file = AI_WEBSITE_ASSISTANT_DIR . 'build/index.asset.php';
		if ( ! file_exists( $asset_file ) ) {
			return; // not built: render_app() says so
		}
		$asset = require $asset_file;
		wp_enqueue_script( 'ai-website-assistant-admin', AI_WEBSITE_ASSISTANT_URL . 'build/index.js', $asset['dependencies'], $asset['version'], true );
		wp_enqueue_style( 'wp-components' );
		if ( file_exists( AI_WEBSITE_ASSISTANT_DIR . 'build/style-index.css' ) ) {
			wp_enqueue_style( 'ai-website-assistant-admin', AI_WEBSITE_ASSISTANT_URL . 'build/style-index.css', array( 'wp-components' ), $asset['version'] );
			wp_style_add_data( 'ai-website-assistant-admin', 'rtl', 'replace' ); // build/style-index-rtl.css for RTL admin languages
		}
		wp_set_script_translations( 'ai-website-assistant-admin', 'ai-website-assistant', AI_WEBSITE_ASSISTANT_DIR . 'languages' );
		wp_add_inline_script(
			'ai-website-assistant-admin',
			'window.aiWebsiteAssistant = ' . wp_json_encode(
				array(
					'page'          => '' === $page ? 'overview' : $page,
					'configured'    => AI_Website_Assistant_Options::is_configured(),
					'connectionUrl' => admin_url( 'admin.php?page=' . self::slug( 'connection' ) ),
					'adminUrl'      => admin_url( 'admin.php' ),
				)
			) . ';',
			'before'
		);
	}

	public static function render_app(): void {
		$page   = self::current_page() ?? '';
		$titles = self::pages()[ $page ];
		echo '<div class="wrap ai-website-assistant-wrap"><h1>' . esc_html( $titles[1] ) . '</h1>';
		if ( ! file_exists( AI_WEBSITE_ASSISTANT_DIR . 'build/index.asset.php' ) ) {
			echo '<div class="notice notice-error"><p>' . esc_html__( 'The plugin\'s admin pages are not built. Run "pnpm install && pnpm build" in the plugin folder, or install the release zip.', 'ai-website-assistant' ) . '</p></div></div>';
			return;
		}
		echo '<div id="ai-website-assistant-app"></div></div>';
	}

	public static function render_connection(): void {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_die( esc_html__( 'You are not allowed to manage the assistant.', 'ai-website-assistant' ) );
		}
		$options = AI_Website_Assistant_Options::all();
		$source  = AI_Website_Assistant_Options::token_source();
		$check   = AI_Website_Assistant_Options::is_configured() ? AI_Website_Assistant_Backend::check() : null;
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Assistant connection', 'ai-website-assistant' ); ?></h1>
			<?php if ( isset( $_GET['saved'] ) ) : // phpcs:ignore WordPress.Security.NonceVerification.Recommended ?>
				<div class="notice notice-success is-dismissible"><p><?php esc_html_e( 'Connection settings saved.', 'ai-website-assistant' ); ?></p></div>
			<?php endif; ?>
			<?php if ( null === $check ) : ?>
				<div class="notice notice-warning"><p><?php esc_html_e( 'Enter the backend address and its API token to manage the assistant from WordPress.', 'ai-website-assistant' ); ?></p></div>
			<?php elseif ( $check['ok'] ) : ?>
				<div class="notice notice-success"><p>
					<?php
					/* translators: 1: chat model, 2: number of indexed passages */
					printf( esc_html__( 'Connected to the assistant backend (model %1$s, %2$s indexed passages).', 'ai-website-assistant' ), esc_html( (string) ( $check['stats']['models']['chat'] ?? '?' ) ), esc_html( (string) ( $check['stats']['index']['document_chunks'] ?? '?' ) ) );
					?>
				</p></div>
			<?php else : ?>
				<div class="notice notice-error"><p><?php echo esc_html( $check['message'] ); ?></p></div>
			<?php endif; ?>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="ai_website_assistant_connection" />
				<?php wp_nonce_field( 'ai_website_assistant_connection' ); ?>
				<h2><?php esc_html_e( 'Backend (admin)', 'ai-website-assistant' ); ?></h2>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="aiwa-backend-url"><?php esc_html_e( 'Backend address', 'ai-website-assistant' ); ?></label></th>
						<td>
							<input type="url" class="regular-text code" id="aiwa-backend-url" name="backend_url" value="<?php echo esc_attr( AI_Website_Assistant_Options::backend_url() ); ?>" <?php disabled( defined( 'AI_WEBSITE_ASSISTANT_BACKEND_URL' ) ); ?> />
							<p class="description"><?php esc_html_e( 'Where this WordPress server reaches the assistant\'s admin API: the admin panel\'s address followed by /api (e.g. https://admin.example.com/api), or the backend itself on a private network (e.g. http://10.0.0.5:8000). Visitors never call it.', 'ai-website-assistant' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="aiwa-api-token"><?php esc_html_e( 'API token', 'ai-website-assistant' ); ?></label></th>
						<td>
							<?php if ( 'constant' === $source ) : ?>
								<p><?php esc_html_e( 'Set in wp-config.php (AI_WEBSITE_ASSISTANT_API_TOKEN).', 'ai-website-assistant' ); ?></p>
							<?php else : ?>
								<input type="password" class="regular-text code" id="aiwa-api-token" name="api_token" autocomplete="off" value=""
									placeholder="<?php echo esc_attr( 'option' === $source ? __( '•••••••• saved (enter a new token to replace it)', 'ai-website-assistant' ) : __( 'ADMIN_API_TOKEN from the backend .env', 'ai-website-assistant' ) ); ?>" />
								<?php if ( 'option' === $source ) : ?>
									<label><input type="checkbox" name="remove_token" value="1" /> <?php esc_html_e( 'Remove the saved token', 'ai-website-assistant' ); ?></label>
								<?php endif; ?>
								<p class="description"><?php esc_html_e( 'The same value as ADMIN_API_TOKEN in the backend\'s .env (at least 32 characters). It is never shown again. You can also define AI_WEBSITE_ASSISTANT_API_TOKEN in wp-config.php.', 'ai-website-assistant' ); ?></p>
							<?php endif; ?>
						</td>
					</tr>
				</table>

				<h2><?php esc_html_e( 'Chat widget', 'ai-website-assistant' ); ?></h2>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><?php esc_html_e( 'Show on the website', 'ai-website-assistant' ); ?></th>
						<td><label><input type="checkbox" name="widget_enabled" value="1" <?php checked( ! empty( $options['widget_enabled'] ) ); ?> /> <?php esc_html_e( 'Add the chat button to every page', 'ai-website-assistant' ); ?></label></td>
					</tr>
					<tr>
						<th scope="row"><label for="aiwa-chat-url"><?php esc_html_e( 'Chat widget address', 'ai-website-assistant' ); ?></label></th>
						<td>
							<input type="url" class="regular-text code" id="aiwa-chat-url" name="chat_url" value="<?php echo esc_attr( AI_Website_Assistant_Options::chat_url() ); ?>" />
							<p class="description">
								<?php
								/* translators: %s: this site's address */
								printf( esc_html__( 'Public address of the chat-ui server, e.g. https://chat.example.com. Its FRAME_ANCESTORS setting must include this site (%s), or browsers refuse to show the chat.', 'ai-website-assistant' ), '<code>' . esc_html( home_url() ) . '</code>' );
								?>
							</p>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="aiwa-position"><?php esc_html_e( 'Button position', 'ai-website-assistant' ); ?></label></th>
						<td>
							<select id="aiwa-position" name="position">
								<option value="right" <?php selected( $options['position'], 'right' ); ?>><?php esc_html_e( 'Bottom right', 'ai-website-assistant' ); ?></option>
								<option value="left" <?php selected( $options['position'], 'left' ); ?>><?php esc_html_e( 'Bottom left', 'ai-website-assistant' ); ?></option>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Language', 'ai-website-assistant' ); ?></th>
						<td><p class="description">
							<?php
							/* translators: %s: site language code */
							printf( esc_html__( 'The widget speaks the visitor\'s language: their own WordPress language if they are signed in, else their browser\'s, else the site language (%s), else English. Supported: French, English, Arabic.', 'ai-website-assistant' ), '<code>' . esc_html( AI_Website_Assistant_Widget::language_code( get_locale() ) ) . '</code>' );
							?>
						</p></td>
					</tr>
				</table>
				<?php submit_button( __( 'Save connection', 'ai-website-assistant' ) ); ?>
			</form>
		</div>
		<?php
	}

	public static function save_connection(): void {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_die( esc_html__( 'You are not allowed to manage the assistant.', 'ai-website-assistant' ), 403 );
		}
		check_admin_referer( 'ai_website_assistant_connection' );
		$values = array(
			'chat_url'       => esc_url_raw( trim( (string) wp_unslash( $_POST['chat_url'] ?? '' ) ) ),
			'widget_enabled' => ! empty( $_POST['widget_enabled'] ),
			'position'       => 'left' === ( $_POST['position'] ?? '' ) ? 'left' : 'right',
		);
		if ( isset( $_POST['backend_url'] ) && ! defined( 'AI_WEBSITE_ASSISTANT_BACKEND_URL' ) ) {
			$values['backend_url'] = esc_url_raw( trim( (string) wp_unslash( $_POST['backend_url'] ) ) );
		}
		AI_Website_Assistant_Options::save( $values );
		if ( ! empty( $_POST['remove_token'] ) ) {
			AI_Website_Assistant_Options::save_token( '' );
		} elseif ( ! empty( $_POST['api_token'] ) ) {
			AI_Website_Assistant_Options::save_token( trim( (string) wp_unslash( $_POST['api_token'] ) ) );
		}
		wp_safe_redirect( admin_url( 'admin.php?page=' . self::slug( 'connection' ) . '&saved=1' ) );
		exit;
	}

	public static function action_links( array $links ): array {
		array_unshift( $links, sprintf( '<a href="%s">%s</a>', esc_url( admin_url( 'admin.php?page=' . self::slug( 'connection' ) ) ), esc_html__( 'Connection', 'ai-website-assistant' ) ) );
		return $links;
	}
}

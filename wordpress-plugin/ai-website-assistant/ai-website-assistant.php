<?php
/**
 * Plugin Name:       AI Website Assistant
 * Description:       Adds an AI assistant (chat widget) that answers visitors from the website's pages and PDFs, and manages it from the WordPress admin: documents, website index, conversations, settings and AI model.
 * Version:           1.0.0
 * Requires at least: 6.6
 * Requires PHP:      8.0
 * Author:            StaysaProd
 * Author URI:        https://www.staysaprod.cloud
 * Text Domain:       ai-website-assistant
 *
 * The AI runs in the assistant's backend (FastAPI), never in WordPress. This plugin:
 * - loads the chat widget (embed.js from the chat-ui server) on every page, in the visitor's language;
 * - adds admin pages that call the backend's admin API through a server-side proxy
 *   (WordPress checks the user's rights, then calls the backend with ADMIN_API_TOKEN).
 */

defined( 'ABSPATH' ) || exit;

define( 'AI_WEBSITE_ASSISTANT_VERSION', '1.0.0' );
define( 'AI_WEBSITE_ASSISTANT_FILE', __FILE__ );
define( 'AI_WEBSITE_ASSISTANT_DIR', plugin_dir_path( __FILE__ ) );
define( 'AI_WEBSITE_ASSISTANT_URL', plugin_dir_url( __FILE__ ) );

require_once AI_WEBSITE_ASSISTANT_DIR . 'includes/class-options.php';
require_once AI_WEBSITE_ASSISTANT_DIR . 'includes/class-backend.php';
require_once AI_WEBSITE_ASSISTANT_DIR . 'includes/class-widget.php';
require_once AI_WEBSITE_ASSISTANT_DIR . 'includes/class-rest-proxy.php';
require_once AI_WEBSITE_ASSISTANT_DIR . 'includes/class-admin.php';

// Translations shipped with the plugin (languages/, e.g. French). The admin pages' JS
// strings load through wp_set_script_translations() in class-admin.php.
add_action(
	'init',
	static function () {
		load_plugin_textdomain( 'ai-website-assistant', false, dirname( plugin_basename( AI_WEBSITE_ASSISTANT_FILE ) ) . '/languages' );
	}
);

AI_Website_Assistant_Widget::init();
AI_Website_Assistant_Rest_Proxy::init();
AI_Website_Assistant_Admin::init();

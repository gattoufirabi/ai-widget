<?php
/**
 * Deleting the plugin removes its WordPress options (connection settings and saved API token).
 * The assistant's documents, index and conversations live in the backend and are not touched.
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'ai_website_assistant' );
delete_option( 'ai_website_assistant_api_token' );

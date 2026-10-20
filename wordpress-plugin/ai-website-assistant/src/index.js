/**
 * AI Website Assistant admin pages in WordPress. PHP renders <div id="ai-website-assistant-app"> and sets
 * window.aiWebsiteAssistant = { page, configured, connectionUrl, adminUrl }.
 */
import { Notice } from '@wordpress/components';
import { createRoot } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import Conversations from './pages/conversations';
import Documents from './pages/documents';
import Overview from './pages/overview';
import Settings from './pages/settings';
import Website from './pages/website';
import './style.scss';

const PAGES = {
	overview: Overview,
	documents: Documents,
	website: Website,
	conversations: Conversations,
	settings: Settings,
};
const config = window.aiWebsiteAssistant || {};

function App() {
	if ( ! config.configured ) {
		return (
			<Notice status="warning" isDismissible={ false }>
				{ __(
					'The assistant backend is not connected yet.',
					'ai-website-assistant'
				) }{ ' ' }
				<a href={ config.connectionUrl }>
					{ __(
						'Set its address and API token',
						'ai-website-assistant'
					) }
				</a>
			</Notice>
		);
	}
	const Page = PAGES[ config.page ] || Overview;
	return <Page />;
}

const root = document.getElementById( 'ai-website-assistant-app' );
if ( root ) {
	createRoot( root ).render( <App /> );
}

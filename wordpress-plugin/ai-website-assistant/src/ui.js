import { Notice, Spinner } from '@wordpress/components';

const config = window.aiWebsiteAssistant || {};

/**
 * Spinner while loading, or the error.
 */
export function Loading( { error } ) {
	if ( error ) {
		return (
			<Notice status="error" isDismissible={ false }>
				{ error }
			</Notice>
		);
	}
	return <Spinner />;
}

/**
 * Admin URL of another plugin page ("" = overview).
 */
export function pageUrl( page ) {
	return `${ config.adminUrl }?page=ai-website-assistant${
		page ? `-${ page }` : ''
	}`;
}

export function Tile( { label, value } ) {
	return (
		<div className="aiwa-tile">
			<div className="aiwa-tile-value">{ value ?? '—' }</div>
			<div className="aiwa-tile-label">{ label }</div>
		</div>
	);
}

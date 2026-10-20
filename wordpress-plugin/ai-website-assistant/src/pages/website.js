import { Button, Notice, SearchControl, Spinner } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import { call, formatDate, useData } from '../api';
import { Loading } from '../ui';

export default function Website() {
	const { data, error, reload } = useData( 'site' );
	const [ crawling, setCrawling ] = useState( false );
	const [ message, setMessage ] = useState( null );
	const [ filter, setFilter ] = useState( '' );

	async function crawl() {
		setCrawling( true );
		setMessage( null );
		try {
			const r = await call( 'site/crawl', { method: 'POST' } );
			setMessage( {
				status: r.errors?.length ? 'warning' : 'success',
				text: sprintf(
					/* translators: 1: pages read, 2: added, 3: unchanged, 4: removed, 5: errors */
					__(
						'%1$d pages read: %2$d entries added, %3$d unchanged, %4$d removed, %5$d errors.',
						'ai-website-assistant'
					),
					r.pages,
					r.added,
					r.unchanged,
					r.removed,
					r.errors?.length ?? 0
				),
			} );
			reload();
		} catch ( err ) {
			setMessage( { status: 'error', text: err.message } );
		} finally {
			setCrawling( false );
		}
	}

	if ( ! data ) {
		return <Loading error={ error } />;
	}
	const needle = filter.toLowerCase();
	const entries = data.entries.filter(
		( e ) =>
			! needle ||
			`${ e.url } ${ e.title } ${ e.section }`
				.toLowerCase()
				.includes( needle )
	);

	return (
		<>
			<p className="aiwa-muted">
				{ sprintf(
					/* translators: 1: website address, 2: date of the last crawl */
					__(
						'Pages of %1$s the assistant can link to. Last crawl: %2$s. It is also re-crawled automatically every day.',
						'ai-website-assistant'
					),
					data.site_url,
					formatDate( data.last_crawl )
				) }
			</p>
			<div className="aiwa-toolbar">
				<Button
					variant="primary"
					onClick={ crawl }
					disabled={ crawling || data.crawling }
				>
					{ __( 'Crawl now', 'ai-website-assistant' ) }
				</Button>
				{ ( crawling || data.crawling ) && (
					<>
						<Spinner />
						<span className="aiwa-muted">
							{ __(
								'Crawling: this can take several minutes. Keep this page open.',
								'ai-website-assistant'
							) }
						</span>
					</>
				) }
				<SearchControl
					__nextHasNoMarginBottom
					value={ filter }
					onChange={ setFilter }
					placeholder={ __( 'Filter pages', 'ai-website-assistant' ) }
				/>
			</div>
			{ message && (
				<Notice
					status={ message.status }
					onRemove={ () => setMessage( null ) }
				>
					{ message.text }
				</Notice>
			) }
			<table className="wp-list-table widefat fixed striped">
				<thead>
					<tr>
						<th style={ { width: '45%' } }>
							{ __( 'Page', 'ai-website-assistant' ) }
						</th>
						<th>{ __( 'Section', 'ai-website-assistant' ) }</th>
						<th>{ __( 'Read on', 'ai-website-assistant' ) }</th>
					</tr>
				</thead>
				<tbody>
					{ entries.map( ( e, i ) => (
						<tr key={ `${ e.url }-${ i }` }>
							<td>
								<strong>{ e.title }</strong>
								<div>
									<a
										href={ e.url }
										target="_blank"
										rel="noreferrer"
									>
										{ e.url }
									</a>
								</div>
							</td>
							<td>
								{ e.kind === 'section' ? (
									e.section
								) : (
									<span className="aiwa-muted">
										{ __(
											'whole page',
											'ai-website-assistant'
										) }
									</span>
								) }
							</td>
							<td>{ formatDate( e.crawled_at ) }</td>
						</tr>
					) ) }
				</tbody>
			</table>
		</>
	);
}

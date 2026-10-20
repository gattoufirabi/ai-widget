import {
	Card,
	CardBody,
	CardHeader,
	SelectControl,
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import { formatDate, useData } from '../api';
import { Loading, pageUrl, Tile } from '../ui';

export default function Overview() {
	const [ days, setDays ] = useState( '30' );
	const { data, error } = useData( 'stats', { days } );
	if ( ! data ) {
		return <Loading error={ error } />;
	}
	const t = data.totals;
	const pct = ( v ) =>
		v === null || v === undefined ? '—' : `${ Math.round( v * 100 ) } %`;
	const secs = ( ms ) => ( ms ? `${ ( ms / 1000 ).toFixed( 1 ) } s` : '—' );
	const num = ( v ) =>
		v === null || v === undefined ? '—' : v.toLocaleString();
	const perDay = ( data.per_day || [] ).filter(
		( d ) => d.prompt_tokens || d.completion_tokens
	);

	return (
		<>
			<div className="aiwa-toolbar">
				<SelectControl
					__nextHasNoMarginBottom
					label={ __( 'Period', 'ai-website-assistant' ) }
					hideLabelFromVision
					value={ days }
					options={ [
						{
							value: '1',
							label: __(
								'Last 24 hours',
								'ai-website-assistant'
							),
						},
						...[ 7, 30, 90 ].map( ( d ) => ( {
							value: String( d ),
							label: sprintf(
								/* translators: %d: number of days */
								__( 'Last %d days', 'ai-website-assistant' ),
								d
							),
						} ) ),
					] }
					onChange={ setDays }
				/>
				<span className="aiwa-muted">
					{ sprintf(
						/* translators: 1: chat model, 2: embedding model */
						__(
							'Answers by %1$s · search with %2$s',
							'ai-website-assistant'
						),
						data.models.chat,
						data.models.embed
					) }
				</span>
			</div>

			<div className="aiwa-tiles">
				<Tile
					label={ __( 'Questions', 'ai-website-assistant' ) }
					value={ t.questions }
				/>
				<Tile
					label={ __(
						'Answered with a source',
						'ai-website-assistant'
					) }
					value={ pct( t.answer_rate ) }
				/>
				<Tile
					label={ __( 'Unanswered', 'ai-website-assistant' ) }
					value={ t.unanswered }
				/>
				<Tile
					label={ __(
						'Visitors (sessions)',
						'ai-website-assistant'
					) }
					value={ t.sessions }
				/>
				<Tile
					label={ __( 'First words after', 'ai-website-assistant' ) }
					value={ secs( t.avg_first_token_ms ) }
				/>
				<Tile
					label={ __( 'Full answer after', 'ai-website-assistant' ) }
					value={ secs( t.avg_latency_ms ) }
				/>
			</div>

			<div className="aiwa-tiles">
				<Tile
					label={ __(
						'Tokens (input + output)',
						'ai-website-assistant'
					) }
					value={ num( t.prompt_tokens + t.completion_tokens ) }
				/>
				<Tile
					label={ __( 'Input tokens', 'ai-website-assistant' ) }
					value={ num( t.prompt_tokens ) }
				/>
				<Tile
					label={ __( 'Output tokens', 'ai-website-assistant' ) }
					value={ num( t.completion_tokens ) }
				/>
				<Tile
					label={ __(
						'Input tokens per conversation (average)',
						'ai-website-assistant'
					) }
					value={ num( t.avg_prompt_tokens_per_session ) }
				/>
				<Tile
					label={ __(
						'Output tokens per conversation (average)',
						'ai-website-assistant'
					) }
					value={ num( t.avg_completion_tokens_per_session ) }
				/>
			</div>

			{ data.limits && (
				<p className="aiwa-muted">
					{ sprintf(
						/* translators: 1: tokens used today, 2: daily limit, 3: tokens used this month, 4: monthly limit */
						__(
							'Token limits, whole website: %1$s / %2$s today, %3$s / %4$s this month.',
							'ai-website-assistant'
						),
						num( data.limits.today.used ),
						data.limits.today.limit
							? num( data.limits.today.limit )
							: __( 'no limit', 'ai-website-assistant' ),
						num( data.limits.month.used ),
						data.limits.month.limit
							? num( data.limits.month.limit )
							: __( 'no limit', 'ai-website-assistant' )
					) }{ ' ' }
					<a href={ pageUrl( 'settings' ) }>
						{ __( 'Change the limits', 'ai-website-assistant' ) }
					</a>
				</p>
			) }

			<div className="aiwa-grid-2">
				<Card>
					<CardHeader>
						<strong>
							{ __(
								'Recent unanswered questions',
								'ai-website-assistant'
							) }
						</strong>
						<a href={ pageUrl( 'conversations' ) }>
							{ __(
								'All conversations',
								'ai-website-assistant'
							) }
						</a>
					</CardHeader>
					<CardBody>
						{ data.recent_unanswered.length === 0 ? (
							<p className="aiwa-muted">
								{ __(
									'None in this period.',
									'ai-website-assistant'
								) }
							</p>
						) : (
							<ul>
								{ data.recent_unanswered.map( ( q, i ) => (
									<li key={ i }>
										{ q.question }{ ' ' }
										<span className="aiwa-muted">
											· { formatDate( q.created_at ) }
										</span>
									</li>
								) ) }
							</ul>
						) }
						<p className="aiwa-muted">
							{ __(
								'Add a document or a website page that answers them, then re-index.',
								'ai-website-assistant'
							) }
						</p>
					</CardBody>
				</Card>

				<Card>
					<CardHeader>
						<strong>
							{ __( 'Index', 'ai-website-assistant' ) }
						</strong>
					</CardHeader>
					<CardBody>
						<div className="aiwa-tiles">
							<Tile
								label={ __(
									'Documents',
									'ai-website-assistant'
								) }
								value={ data.index.documents }
							/>
							<Tile
								label={ __(
									'Document passages',
									'ai-website-assistant'
								) }
								value={ data.index.document_chunks }
							/>
							<Tile
								label={ __(
									'Website entries',
									'ai-website-assistant'
								) }
								value={ data.index.site_entries }
							/>
						</div>
					</CardBody>
				</Card>
			</div>

			<Card>
				<CardHeader>
					<strong>
						{ __( 'Usage by model', 'ai-website-assistant' ) }
					</strong>
				</CardHeader>
				<CardBody>
					<table className="wp-list-table widefat striped">
						<thead>
							<tr>
								<th>
									{ __( 'Model', 'ai-website-assistant' ) }
								</th>
								<th>
									{ __(
										'Questions',
										'ai-website-assistant'
									) }
								</th>
								<th>
									{ __(
										'Input tokens',
										'ai-website-assistant'
									) }
								</th>
								<th>
									{ __(
										'Output tokens',
										'ai-website-assistant'
									) }
								</th>
							</tr>
						</thead>
						<tbody>
							{ ( data.per_model || [] ).map( ( m ) => (
								<tr key={ m.model ?? 'unknown' }>
									<td>
										{ m.model ??
											__(
												'not recorded',
												'ai-website-assistant'
											) }
									</td>
									<td>{ m.questions }</td>
									<td>
										{ (
											m.prompt_tokens ?? 0
										).toLocaleString() }
									</td>
									<td>
										{ (
											m.completion_tokens ?? 0
										).toLocaleString() }
									</td>
								</tr>
							) ) }
						</tbody>
					</table>
				</CardBody>
			</Card>

			<Card style={ { marginTop: 16 } }>
				<CardHeader>
					<strong>
						{ __( 'Tokens per day', 'ai-website-assistant' ) }
					</strong>
				</CardHeader>
				<CardBody>
					{ perDay.length === 0 ? (
						<p className="aiwa-muted">
							{ __(
								'No token usage recorded in this period.',
								'ai-website-assistant'
							) }
						</p>
					) : (
						<table className="wp-list-table widefat striped">
							<thead>
								<tr>
									<th>
										{ __( 'Day', 'ai-website-assistant' ) }
									</th>
									<th>
										{ __(
											'Questions',
											'ai-website-assistant'
										) }
									</th>
									<th>
										{ __(
											'Input tokens',
											'ai-website-assistant'
										) }
									</th>
									<th>
										{ __(
											'Output tokens',
											'ai-website-assistant'
										) }
									</th>
								</tr>
							</thead>
							<tbody>
								{ perDay
									.slice()
									.reverse()
									.map( ( d ) => (
										<tr key={ d.day }>
											<td>{ d.day }</td>
											<td>{ d.questions }</td>
											<td>{ num( d.prompt_tokens ) }</td>
											<td>
												{ num( d.completion_tokens ) }
											</td>
										</tr>
									) ) }
							</tbody>
						</table>
					) }
					<p className="aiwa-muted">
						{ __(
							"Multiply by the provider's prices to estimate API costs; self-hosted models have no per-token cost.",
							'ai-website-assistant'
						) }
					</p>
				</CardBody>
			</Card>
		</>
	);
}

import { Button, SearchControl, ToggleControl } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import { formatDate, useData } from '../api';
import { Loading } from '../ui';

const PAGE_SIZE = 25;

export default function Conversations() {
	const [ q, setQ ] = useState( '' );
	const [ unanswered, setUnanswered ] = useState( false );
	const [ offset, setOffset ] = useState( 0 );
	const { data, error } = useData( 'conversations', {
		q,
		unanswered: unanswered ? 'true' : 'false',
		limit: PAGE_SIZE,
		offset,
	} );

	const STATUS = {
		ok: __( 'Answered', 'ai-website-assistant' ),
		error: __( 'Error', 'ai-website-assistant' ),
		aborted: __( 'Interrupted', 'ai-website-assistant' ),
		limited: __( 'Limit reached', 'ai-website-assistant' ),
	};

	return (
		<>
			<p className="aiwa-muted">
				{ __(
					'What visitors asked and how the assistant answered. Anonymous: no IP addresses or names are stored.',
					'ai-website-assistant'
				) }
			</p>
			<div className="aiwa-toolbar">
				<SearchControl
					__nextHasNoMarginBottom
					value={ q }
					onChange={ ( v ) => {
						setQ( v );
						setOffset( 0 );
					} }
					placeholder={ __(
						'Search questions and answers',
						'ai-website-assistant'
					) }
				/>
				<ToggleControl
					__nextHasNoMarginBottom
					label={ __( 'Unanswered only', 'ai-website-assistant' ) }
					checked={ unanswered }
					onChange={ ( v ) => {
						setUnanswered( v );
						setOffset( 0 );
					} }
				/>
				{ data && (
					<span className="aiwa-muted">
						{ sprintf(
							/* translators: %d: number of questions */
							__( '%d question(s)', 'ai-website-assistant' ),
							data.total
						) }
					</span>
				) }
			</div>

			{ ! data ? (
				<Loading error={ error } />
			) : (
				<>
					<table className="wp-list-table widefat fixed striped">
						<thead>
							<tr>
								<th style={ { width: '55%' } }>
									{ __(
										'Question and answer',
										'ai-website-assistant'
									) }
								</th>
								<th>
									{ __( 'Result', 'ai-website-assistant' ) }
								</th>
								<th>
									{ __(
										'Model and tokens',
										'ai-website-assistant'
									) }
								</th>
								<th>
									{ __( 'Date', 'ai-website-assistant' ) }
								</th>
							</tr>
						</thead>
						<tbody>
							{ data.items.length === 0 && (
								<tr>
									<td colSpan="4">
										{ __(
											'No conversations match.',
											'ai-website-assistant'
										) }
									</td>
								</tr>
							) }
							{ data.items.map( ( c ) => (
								<tr key={ c.id }>
									<td>
										<strong>{ c.question }</strong>
										<div className="aiwa-answer">
											{ c.answer || '—' }
										</div>
										{ c.page_url && (
											<div className="aiwa-muted">
												{ c.page_url }
											</div>
										) }
									</td>
									<td>
										{ c.status === 'ok' && ! c.grounded
											? __(
													'No source cited',
													'ai-website-assistant'
											  )
											: STATUS[ c.status ] ?? c.status }
										{ c.lang && (
											<div className="aiwa-muted">
												{ c.lang }
											</div>
										) }
									</td>
									<td>
										{ c.model ?? '—' }
										{ c.prompt_tokens !== null &&
											c.prompt_tokens !== undefined && (
												<div className="aiwa-muted">
													{ c.prompt_tokens } /{ ' ' }
													{ c.completion_tokens }
												</div>
											) }
									</td>
									<td>{ formatDate( c.created_at ) }</td>
								</tr>
							) ) }
						</tbody>
					</table>
					<div className="aiwa-toolbar">
						<Button
							variant="secondary"
							disabled={ offset === 0 }
							onClick={ () =>
								setOffset( Math.max( 0, offset - PAGE_SIZE ) )
							}
						>
							{ __( 'Newer', 'ai-website-assistant' ) }
						</Button>
						<Button
							variant="secondary"
							disabled={ offset + PAGE_SIZE >= data.total }
							onClick={ () => setOffset( offset + PAGE_SIZE ) }
						>
							{ __( 'Older', 'ai-website-assistant' ) }
						</Button>
					</div>
				</>
			) }
		</>
	);
}

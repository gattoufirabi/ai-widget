import {
	Button,
	FormFileUpload,
	Modal,
	Notice,
	Spinner,
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import { call, formatBytes, formatDate, useData } from '../api';
import { Loading } from '../ui';

export default function Documents() {
	const { data, error, reload } = useData( 'documents' );
	const [ busy, setBusy ] = useState( '' );
	const [ message, setMessage ] = useState( null );
	const [ preview, setPreview ] = useState( null );

	async function run( label, action ) {
		setBusy( label );
		setMessage( null );
		try {
			setMessage( { status: 'success', text: await action() } );
			reload();
		} catch ( err ) {
			setMessage( { status: 'error', text: err.message } );
		} finally {
			setBusy( '' );
		}
	}

	function upload( files ) {
		const list = Array.from( files || [] );
		run( 'upload', async () => {
			const done = [];
			for ( const file of list ) {
				const body = new window.FormData();
				body.append( 'file', file );
				const result = await call( 'documents', {
					method: 'POST',
					body,
				} );
				done.push(
					sprintf(
						/* translators: 1: file name, 2: number of passages */
						__( '%1$s: %2$d passages', 'ai-website-assistant' ),
						result.filename,
						result.chunks
					)
				);
			}
			return done.join( ' · ' );
		} );
	}

	function remove( doc ) {
		if (
			// eslint-disable-next-line no-alert -- a native confirmation is enough before deleting
			! window.confirm(
				sprintf(
					/* translators: %s: document title */
					__(
						'Delete "%s" and its indexed passages?',
						'ai-website-assistant'
					),
					doc.title
				)
			)
		) {
			return;
		}
		run( doc.filename, async () => {
			await call( `documents/${ doc.filename }`, { method: 'DELETE' } );
			return sprintf(
				/* translators: %s: document title */
				__( '"%s" deleted.', 'ai-website-assistant' ),
				doc.title
			);
		} );
	}

	function reindex() {
		run( 'reindex', async () => {
			const results = await call( 'documents/reindex', {
				method: 'POST',
			} );
			const changed = results.filter(
				( r ) => r.status !== 'unchanged'
			).length;
			return sprintf(
				/* translators: 1: number of files, 2: number of changed files */
				__(
					'%1$d files checked, %2$d updated.',
					'ai-website-assistant'
				),
				results.length,
				changed
			);
		} );
	}

	async function showText( doc ) {
		setPreview( { title: doc.title } );
		try {
			setPreview( {
				title: doc.title,
				...( await call( `documents/${ doc.filename }/text` ) ),
			} );
		} catch ( err ) {
			setPreview( { title: doc.title, error: err.message } );
		}
	}

	return (
		<>
			<p className="aiwa-muted">
				{ __(
					'PDFs the assistant answers from. Only add public documents: their text can be quoted to any visitor.',
					'ai-website-assistant'
				) }
			</p>
			<div className="aiwa-toolbar">
				<FormFileUpload
					accept="application/pdf,.pdf"
					multiple
					onChange={ ( e ) => upload( e.target.files ) }
					render={ ( { openFileDialog } ) => (
						<Button
							variant="primary"
							onClick={ openFileDialog }
							disabled={ !! busy }
						>
							{ __( 'Upload PDFs', 'ai-website-assistant' ) }
						</Button>
					) }
				/>
				<Button
					variant="secondary"
					onClick={ reindex }
					disabled={ !! busy }
				>
					{ __( 'Re-index all', 'ai-website-assistant' ) }
				</Button>
				{ busy && <Spinner /> }
			</div>
			{ message && (
				<Notice
					status={ message.status }
					onRemove={ () => setMessage( null ) }
				>
					{ message.text }
				</Notice>
			) }

			{ ! data ? (
				<Loading error={ error } />
			) : (
				<table className="wp-list-table widefat fixed striped">
					<thead>
						<tr>
							<th style={ { width: '40%' } }>
								{ __( 'Document', 'ai-website-assistant' ) }
							</th>
							<th>
								{ __( 'Passages', 'ai-website-assistant' ) }
							</th>
							<th>
								{ __(
									'Pages with text',
									'ai-website-assistant'
								) }
							</th>
							<th>{ __( 'Size', 'ai-website-assistant' ) }</th>
							<th>{ __( 'Indexed', 'ai-website-assistant' ) }</th>
							<th>{ __( 'Actions', 'ai-website-assistant' ) }</th>
						</tr>
					</thead>
					<tbody>
						{ data.length === 0 && (
							<tr>
								<td colSpan="6">
									{ __(
										'No documents yet.',
										'ai-website-assistant'
									) }
								</td>
							</tr>
						) }
						{ data.map( ( doc ) => (
							<tr key={ doc.filename }>
								<td>
									<strong>{ doc.title }</strong>
									<div className="aiwa-muted">
										{ doc.filename }
									</div>
									{ ! doc.indexed && (
										<div className="aiwa-muted">
											{ __(
												'Not indexed: no readable text (scanned without OCR?)',
												'ai-website-assistant'
											) }
										</div>
									) }
								</td>
								<td>{ doc.chunks }</td>
								<td>{ doc.pages_with_text }</td>
								<td>{ formatBytes( doc.size_bytes ) }</td>
								<td>{ formatDate( doc.ingested_at ) }</td>
								<td>
									{ doc.indexed && (
										<Button
											variant="link"
											onClick={ () => showText( doc ) }
										>
											{ __(
												'View text',
												'ai-website-assistant'
											) }
										</Button>
									) }{ ' ' }
									<Button
										variant="link"
										isDestructive
										onClick={ () => remove( doc ) }
										disabled={ !! busy }
									>
										{ __(
											'Delete',
											'ai-website-assistant'
										) }
									</Button>
								</td>
							</tr>
						) ) }
					</tbody>
				</table>
			) }

			{ preview && (
				<Modal
					title={ preview.title }
					onRequestClose={ () => setPreview( null ) }
					size="large"
				>
					{ ! preview.pages ? (
						<Loading error={ preview.error } />
					) : (
						preview.pages.map( ( p ) => (
							<div key={ p.page }>
								<h3>
									{ sprintf(
										/* translators: %d: page number */
										__( 'Page %d', 'ai-website-assistant' ),
										p.page
									) }
								</h3>
								{ p.chunks.map( ( c, i ) => (
									<div key={ i } className="aiwa-pre">
										{ c }
									</div>
								) ) }
							</div>
						) )
					) }
				</Modal>
			) }
		</>
	);
}

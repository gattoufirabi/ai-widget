/**
 * Calls the assistant backend's admin API through the plugin's REST proxy
 * (/wp-json/ai-website-assistant/v1/admin?path=...). apiFetch adds the WordPress REST nonce.
 */
import apiFetch from '@wordpress/api-fetch';
import { useCallback, useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { addQueryArgs } from '@wordpress/url';

export function call( path, { method = 'GET', query = {}, data, body } = {} ) {
	return apiFetch( {
		path: addQueryArgs( '/ai-website-assistant/v1/admin', {
			...query,
			path,
		} ),
		method,
		data,
		body,
	} ).catch( ( error ) => {
		throw new Error( errorMessage( error ) );
	} );
}

/**
 * Backend errors carry `detail` (a string or a list of validation errors); WordPress errors carry `message`.
 */
function errorMessage( error ) {
	const detail = error?.detail;
	if ( typeof detail === 'string' ) {
		return detail;
	}
	if ( Array.isArray( detail ) ) {
		return detail
			.map( ( d ) => `${ d.loc?.slice( -1 )[ 0 ] ?? '' }: ${ d.msg }` )
			.join( '; ' );
	}
	return (
		error?.message || __( 'The request failed.', 'ai-website-assistant' )
	);
}

/**
 * Load data; `reload()` fetches again. `path` null = don't load yet.
 */
export function useData( path, query = {} ) {
	const key = JSON.stringify( query );
	const [ state, setState ] = useState( { loading: path !== null } );
	const [ version, setVersion ] = useState( 0 );

	useEffect( () => {
		if ( path === null ) {
			return undefined;
		}
		let cancelled = false;
		setState( ( s ) => ( { ...s, loading: true } ) );
		call( path, { query: JSON.parse( key ) } )
			.then(
				( data ) => ! cancelled && setState( { data, loading: false } )
			)
			.catch(
				( err ) =>
					! cancelled &&
					setState( { error: err.message, loading: false } )
			);
		return () => {
			cancelled = true;
		};
	}, [ path, key, version ] );

	const reload = useCallback( () => setVersion( ( v ) => v + 1 ), [] );
	return { ...state, reload };
}

export function formatDate( iso ) {
	return iso
		? new Date( iso ).toLocaleString( undefined, {
				dateStyle: 'medium',
				timeStyle: 'short',
		  } )
		: '—';
}

export function formatBytes( bytes ) {
	if ( bytes === null || bytes === undefined ) {
		return '—';
	}
	const units = [ 'B', 'KB', 'MB', 'GB' ];
	let i = 0;
	let n = bytes;
	while ( n >= 1024 && i < units.length - 1 ) {
		n /= 1024;
		i++;
	}
	return `${ n.toFixed( i ? 1 : 0 ) } ${ units[ i ] }`;
}

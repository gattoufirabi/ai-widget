import {
	Button,
	Card,
	CardBody,
	CardHeader,
	ComboboxControl,
	ExternalLink,
	Notice,
	TextareaControl,
	TextControl,
} from '@wordpress/components';
import { useEffect, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import { call, useData } from '../api';
import { Loading } from '../ui';

const LANGS = [
	{ code: 'fr', label: 'Français' },
	{ code: 'en', label: 'English' },
	{ code: 'ar', label: 'العربية' },
];

export default function Settings() {
	const { data, error } = useData( 'settings' );
	const [ form, setForm ] = useState( null );
	const [ saving, setSaving ] = useState( false );
	const [ message, setMessage ] = useState( null );

	useEffect( () => {
		if ( data ) {
			setForm( data );
		}
	}, [ data ] );

	if ( ! form ) {
		return <Loading error={ error } />;
	}
	const set = ( key, value ) =>
		setForm( ( f ) => ( { ...f, [ key ]: value } ) );

	async function save() {
		setSaving( true );
		setMessage( null );
		try {
			setForm(
				await call( 'settings', {
					method: 'PUT',
					data: {
						...form,
						contact_url: form.contact_url || null,
						suggestions: Object.fromEntries(
							Object.entries( form.suggestions ).map(
								( [ lang, list ] ) => [
									lang,
									list
										.map( ( q ) => q.trim() )
										.filter( Boolean ),
								]
							)
						),
					},
				} )
			);
			setMessage( {
				status: 'success',
				text: __(
					'Settings saved. The widget uses them for new conversations.',
					'ai-website-assistant'
				),
			} );
		} catch ( err ) {
			setMessage( { status: 'error', text: err.message } );
		} finally {
			setSaving( false );
		}
	}

	return (
		<>
			{ message && (
				<Notice
					status={ message.status }
					onRemove={ () => setMessage( null ) }
				>
					{ message.text }
				</Notice>
			) }
			<div className="aiwa-grid-2">
				<Card>
					<CardHeader>
						<strong>
							{ __( 'Identity', 'ai-website-assistant' ) }
						</strong>
					</CardHeader>
					<CardBody>
						<TextControl
							__nextHasNoMarginBottom
							__next40pxDefaultSize
							label={ __(
								'Organization name',
								'ai-website-assistant'
							) }
							help={ __(
								"How the assistant names the company it works for. Empty: the website's address.",
								'ai-website-assistant'
							) }
							value={ form.organization_name }
							maxLength={ 80 }
							onChange={ ( v ) => set( 'organization_name', v ) }
						/>
						<p />
						<TextControl
							__nextHasNoMarginBottom
							__next40pxDefaultSize
							label={ __(
								'Assistant name',
								'ai-website-assistant'
							) }
							value={ form.assistant_name }
							maxLength={ 60 }
							onChange={ ( v ) => set( 'assistant_name', v ) }
						/>
						<p />
						<TextControl
							__nextHasNoMarginBottom
							__next40pxDefaultSize
							type="color"
							label={ __( 'Main color', 'ai-website-assistant' ) }
							value={ form.color }
							onChange={ ( v ) => set( 'color', v ) }
						/>
						<p />
						<TextControl
							__nextHasNoMarginBottom
							__next40pxDefaultSize
							type="url"
							label={ __(
								'Contact page URL (optional)',
								'ai-website-assistant'
							) }
							value={ form.contact_url ?? '' }
							onChange={ ( v ) =>
								set( 'contact_url', v || null )
							}
						/>
					</CardBody>
				</Card>
				<Card>
					<CardHeader>
						<strong>
							{ __( 'Greeting', 'ai-website-assistant' ) }
						</strong>
					</CardHeader>
					<CardBody>
						{ LANGS.map( ( { code, label } ) => (
							<div key={ code } className="aiwa-lang">
								<TextareaControl
									__nextHasNoMarginBottom
									label={ label }
									dir={ code === 'ar' ? 'rtl' : 'ltr' }
									rows={ 2 }
									maxLength={ 500 }
									value={ form.greeting[ code ] }
									onChange={ ( v ) =>
										set( 'greeting', {
											...form.greeting,
											[ code ]: v,
										} )
									}
								/>
								<TextareaControl
									__nextHasNoMarginBottom
									aria-label={ sprintf(
										/* translators: %s: language name */
										__(
											'Example questions (%s)',
											'ai-website-assistant'
										),
										label
									) }
									dir={ code === 'ar' ? 'rtl' : 'ltr' }
									rows={ 2 }
									placeholder={ __(
										'Example questions, one per line',
										'ai-website-assistant'
									) }
									value={ form.suggestions[ code ].join(
										'\n'
									) }
									onChange={ ( v ) =>
										set( 'suggestions', {
											...form.suggestions,
											[ code ]: v
												.split( '\n' )
												.slice( 0, 4 ),
										} )
									}
								/>
							</div>
						) ) }
						<p className="aiwa-muted">
							{ __(
								'First message visitors see, and up to 4 example questions (one per line), in the language of the page.',
								'ai-website-assistant'
							) }
						</p>
					</CardBody>
				</Card>
			</div>

			<BusinessRulesCard
				value={ form.business_rules }
				organizationName={ form.organization_name }
				onChange={ ( v ) => set( 'business_rules', v ) }
			/>

			<Card style={ { marginBottom: 16 } }>
				<CardHeader>
					<strong>
						{ __( 'Extra instructions', 'ai-website-assistant' ) }
					</strong>
				</CardHeader>
				<CardBody>
					<TextareaControl
						__nextHasNoMarginBottom
						help={ __(
							"Added to the assistant's rules: tone, topics to avoid, what to recommend. They can't override the core rules (answer only from the documents and website, cite sources, no invented facts).",
							'ai-website-assistant'
						) }
						rows={ 5 }
						maxLength={ 2000 }
						value={ form.extra_instructions }
						onChange={ ( v ) => set( 'extra_instructions', v ) }
					/>
				</CardBody>
			</Card>

			<ModelCard
				value={ form.chat_model }
				onChange={ ( v ) => set( 'chat_model', v ) }
			/>

			<UsageLimitsCard
				value={ form.usage_limits }
				onChange={ ( v ) => set( 'usage_limits', v ) }
			/>

			<p>
				<Button
					variant="primary"
					onClick={ save }
					isBusy={ saving }
					disabled={ saving }
				>
					{ __( 'Save settings', 'ai-website-assistant' ) }
				</Button>
			</p>
		</>
	);
}

const LOCAL = 'local';
const CUSTOM = 'custom'; // an OpenAI-compatible API that isn't in the catalog

const hostOf = ( url ) => {
	try {
		return url ? new URL( url ).hostname : '';
	} catch {
		return '';
	}
};

/**
 * Which catalog entry the saved choice is ("local", a catalog id, or "custom").
 */
function presetOf( choice, catalog ) {
	if ( choice.provider === 'local' ) {
		return LOCAL;
	}
	if ( choice.provider !== 'openai_compatible' ) {
		return choice.provider;
	}
	const host = hostOf( choice.base_url );
	return (
		catalog.find(
			( p ) =>
				p.provider === 'openai_compatible' &&
				hostOf( p.base_url ) === host
		)?.id ?? CUSTOM
	);
}

/**
 * A ComboboxControl (type to filter) whose options can carry a hint line.
 * With `allowCustom`, the typed text is offered as a value when no option has it.
 */
function SearchableSelect( {
	options,
	value,
	onChange,
	allowCustom,
	...props
} ) {
	const [ typed, setTyped ] = useState( '' );
	const text = typed.trim();
	const items =
		allowCustom &&
		text &&
		! options.some( ( o ) => o.value.toLowerCase() === text.toLowerCase() )
			? [
					...options,
					{
						value: text,
						label: sprintf(
							/* translators: %s: text typed in the search box */
							__( 'Use “%s”', 'ai-website-assistant' ),
							text
						),
					},
			  ]
			: options;
	return (
		<ComboboxControl
			__nextHasNoMarginBottom
			__next40pxDefaultSize
			allowReset={ false }
			{ ...props }
			options={ items }
			value={ value }
			onFilterValueChange={ setTyped }
			onChange={ ( v ) => {
				if ( v !== null && v !== undefined ) {
					onChange( v );
				}
			} }
			__experimentalRenderItem={ ( { item } ) => (
				<div>
					<div>{ item.label }</div>
					{ item.hint && (
						<small className="aiwa-option-hint">
							{ item.hint }
						</small>
					) }
				</div>
			) }
		/>
	);
}

/**
 * "AI model" card: which model writes the answers. Saved with the other settings.
 */
function ModelCard( { value, onChange } ) {
	const { data: options, error, reload } = useData( 'models' );
	const catalog = options?.catalog ?? [];
	const [ test, setTest ] = useState( null );
	const [ testing, setTesting ] = useState( false );
	const [ keyVersion, setKeyVersion ] = useState( 0 ); // a saved key re-reads the model list
	const preset = presetOf( value, catalog );
	const entry = catalog.find( ( p ) => p.id === preset );
	const update = ( patch ) => {
		setTest( null );
		onChange( { ...value, ...patch } );
	};

	function pickPreset( id ) {
		if ( id === preset ) {
			return;
		}
		if ( id === LOCAL ) {
			update( { provider: 'local', model: '', base_url: null } );
		} else if ( id === CUSTOM ) {
			update( {
				provider: 'openai_compatible',
				model: '',
				base_url: null,
			} );
		} else {
			const p = catalog.find( ( c ) => c.id === id );
			if ( p ) {
				update( {
					provider: p.provider,
					model: p.models[ 0 ] ?? '',
					base_url: p.base_url,
				} );
			}
		}
	}

	async function runTest() {
		setTesting( true );
		setTest( null );
		try {
			setTest(
				await call( 'models/test', { method: 'POST', data: value } )
			);
		} catch ( err ) {
			setTest( { ok: false, model: value.model, error: err.message } );
		} finally {
			setTesting( false );
		}
	}

	const providerOptions = [
		{
			value: LOCAL,
			label: __( 'Self-hosted (Ollama)', 'ai-website-assistant' ),
			hint:
				options?.local_available === false
					? __(
							"Not available: no Ollama on the assistant's server",
							'ai-website-assistant'
					  )
					: __(
							"On the assistant's server: questions never leave it; fixed monthly cost",
							'ai-website-assistant'
					  ),
			disabled: options?.local_available === false,
		},
		...catalog.map( ( p ) => {
			const host =
				hostOf( p.base_url ) ||
				( p.provider === 'anthropic'
					? 'api.anthropic.com'
					: 'api.openai.com' );
			return {
				value: p.id,
				label: p.name,
				hint: p.key
					? sprintf(
							/* translators: %s: API host name */
							__( '%s · key saved', 'ai-website-assistant' ),
							host
					  )
					: host,
			};
		} ),
		{
			value: CUSTOM,
			label: __( 'Other OpenAI-compatible API', 'ai-website-assistant' ),
			hint: __( 'Enter its address yourself', 'ai-website-assistant' ),
		},
	];

	return (
		<Card style={ { marginBottom: 16 } }>
			<CardHeader>
				<strong>{ __( 'AI model', 'ai-website-assistant' ) }</strong>
			</CardHeader>
			<CardBody>
				<p className="aiwa-muted">
					{ __(
						"Which model writes the answers. Search (embeddings) is set on the assistant's server and doesn't change when you switch, so the documents don't need re-indexing.",
						'ai-website-assistant'
					) }
				</p>
				{ error && (
					<Notice status="error" isDismissible={ false }>
						{ error }
					</Notice>
				) }
				{ options?.local_available === false &&
					value.provider === 'local' && (
						<Notice status="warning" isDismissible={ false }>
							{ __(
								"There is no self-hosted model on the assistant's server (no Ollama). Choose an AI API below, or the assistant can't answer.",
								'ai-website-assistant'
							) }
						</Notice>
					) }

				<div className="aiwa-grid-2 aiwa-model-fields">
					<div>
						<SearchableSelect
							label={ __( 'Provider', 'ai-website-assistant' ) }
							options={ providerOptions }
							value={ preset }
							onChange={ pickPreset }
						/>
						{ entry && (
							<ExternalLink href={ entry.key_url }>
								{ sprintf(
									/* translators: %s: provider name */
									__(
										'Create an API key at %s',
										'ai-website-assistant'
									),
									entry.name
								) }
							</ExternalLink>
						) }
					</div>
					{ preset === CUSTOM && (
						<TextControl
							__nextHasNoMarginBottom
							__next40pxDefaultSize
							type="url"
							label={ __(
								'API address (base URL)',
								'ai-website-assistant'
							) }
							help={ __(
								"Any API that speaks OpenAI's Chat Completions format.",
								'ai-website-assistant'
							) }
							value={ value.base_url ?? '' }
							placeholder="https://api.example.com/v1"
							onChange={ ( v ) =>
								update( { base_url: v || null } )
							}
						/>
					) }
				</div>

				{ value.provider !== 'local' && (
					<ApiKeyField
						provider={ value.provider }
						baseUrl={ value.base_url }
						onSaved={ () => {
							reload();
							setKeyVersion( ( v ) => v + 1 );
						} }
					/>
				) }

				<ModelField
					value={ value }
					options={ options }
					entry={ entry }
					keyVersion={ keyVersion }
					onChange={ ( model ) => update( { model } ) }
				/>

				{ value.provider !== 'local' && (
					<Notice status="warning" isDismissible={ false }>
						{ sprintf(
							/* translators: %s: provider name */
							__(
								"With this option, each visitor question and the matching passages from your documents are sent to %s. Check with compliance before switching, and keep an eye on the provider's bill.",
								'ai-website-assistant'
							),
							entry?.name ??
								__( 'that provider', 'ai-website-assistant' )
						) }
					</Notice>
				) }

				<div className="aiwa-toolbar">
					<Button
						variant="secondary"
						onClick={ runTest }
						isBusy={ testing }
						disabled={
							testing ||
							( value.provider !== 'local' && ! value.model )
						}
					>
						{ __( 'Test this model', 'ai-website-assistant' ) }
					</Button>
					{ test?.ok && (
						<span>
							{ sprintf(
								/* translators: 1: model, 2: seconds, 3: reply */
								__(
									'%1$s answered in %2$s s: "%3$s"',
									'ai-website-assistant'
								),
								test.model,
								( test.latency_ms / 1000 ).toFixed( 1 ),
								test.reply
							) }
						</span>
					) }
					{ test && ! test.ok && (
						<span style={ { color: '#d63638' } }>
							{ test.error }
						</span>
					) }
				</div>
				<p className="aiwa-muted">
					{ __(
						'The choice applies to new answers once you save the settings.',
						'ai-website-assistant'
					) }
				</p>
			</CardBody>
		</Card>
	);
}

/**
 * The model list: the provider's own (read with the saved key), else the catalog's examples.
 */
function ModelField( { value, options, entry, keyVersion, onChange } ) {
	const [ listed, setListed ] = useState( null );
	const [ refresh, setRefresh ] = useState( 0 );
	const canList =
		value.provider !== 'local' &&
		! ( value.provider === 'openai_compatible' && ! value.base_url );
	const key = `${ value.provider }|${
		value.base_url ?? ''
	}#${ refresh }.${ keyVersion }`;

	useEffect( () => {
		if ( ! canList ) {
			return undefined;
		}
		let cancelled = false;
		call( 'models/available', {
			method: 'POST',
			data: { provider: value.provider, base_url: value.base_url },
		} )
			.then( ( r ) => ! cancelled && setListed( { key, ...r } ) )
			.catch(
				( err ) =>
					! cancelled &&
					setListed( { key, models: [], error: err.message } )
			);
		return () => {
			cancelled = true;
		};
	}, [ canList, key, value.provider, value.base_url ] );

	if ( value.provider === 'local' ) {
		const local = options?.local_models ?? [];
		return (
			<SearchableSelect
				label={ __( 'Model', 'ai-website-assistant' ) }
				options={ [
					{
						value: '',
						label: sprintf(
							/* translators: %s: default model name */
							__( 'Server default (%s)', 'ai-website-assistant' ),
							options?.default_local_model ?? '…'
						),
					},
					...local
						.filter( ( m ) => m !== options?.default_local_model )
						.map( ( m ) => ( { value: m, label: m } ) ),
				] }
				value={ value.model }
				onChange={ onChange }
				help={ __(
					"Models installed with Ollama on the assistant's server. A larger model must fit in the GPU's memory.",
					'ai-website-assistant'
				) }
			/>
		);
	}

	const loading = canList && listed?.key !== key;
	const current = listed?.key === key ? listed : null;
	const fromProvider = current?.models ?? [];
	const names = fromProvider.length ? fromProvider : entry?.models ?? [];
	const modelOptions = names.map( ( m ) => ( { value: m, label: m } ) );
	if ( value.model && ! names.includes( value.model ) ) {
		modelOptions.unshift( {
			value: value.model,
			label: value.model,
			hint: __( 'Current choice', 'ai-website-assistant' ),
		} );
	}

	let help;
	if ( fromProvider.length ) {
		help = sprintf(
			/* translators: %d: number of models */
			__(
				'%d chat models offered by the provider to your key.',
				'ai-website-assistant'
			),
			fromProvider.length
		);
	} else if ( current?.error ) {
		help = sprintf(
			/* translators: %s: error message */
			__(
				"The provider's list couldn't be read (%s). Save the API key above, then refresh.",
				'ai-website-assistant'
			),
			current.error
		);
	} else {
		help = __(
			"Save the API key above to see the provider's models.",
			'ai-website-assistant'
		);
	}

	return (
		<div className="aiwa-model-field">
			<SearchableSelect
				label={ __( 'Model', 'ai-website-assistant' ) }
				options={ modelOptions }
				value={ value.model }
				onChange={ onChange }
				allowCustom
				placeholder={
					loading
						? __(
								"Loading the provider's models…",
								'ai-website-assistant'
						  )
						: __(
								'Search, or type the exact name',
								'ai-website-assistant'
						  )
				}
				help={ `${ help } ${ __(
					'Not in the list? Type its exact name. Use "Test this model" before saving.',
					'ai-website-assistant'
				) }` }
			/>
			<Button
				variant="link"
				disabled={ loading || ! canList }
				onClick={ () => setRefresh( ( n ) => n + 1 ) }
			>
				{ loading
					? __( 'Loading…', 'ai-website-assistant' )
					: __( 'Refresh list', 'ai-website-assistant' ) }
			</Button>
		</div>
	);
}

function ApiKeyField( { provider, baseUrl, onSaved } ) {
	const [ key, setKey ] = useState( '' );
	const [ saving, setSaving ] = useState( false );
	const [ message, setMessage ] = useState( null );
	const needsAddress = provider === 'openai_compatible' && ! baseUrl;
	const { data: status, reload } = useData(
		needsAddress ? null : 'models/key-source',
		baseUrl ? { provider, base_url: baseUrl } : { provider }
	);
	const source = needsAddress ? null : status?.source ?? null;

	useEffect( () => setMessage( null ), [ provider, baseUrl ] );

	async function save( apiKey ) {
		setSaving( true );
		try {
			await call( `models/keys/${ provider }`, {
				method: 'PUT',
				data: { api_key: apiKey, base_url: baseUrl },
			} );
			setKey( '' );
			setMessage(
				apiKey
					? __( 'API key saved.', 'ai-website-assistant' )
					: __( 'Saved API key removed.', 'ai-website-assistant' )
			);
			reload();
			onSaved();
		} catch ( err ) {
			setMessage( err.message );
		} finally {
			setSaving( false );
		}
	}

	const SOURCES = {
		admin: __( 'Key saved in the admin panel.', 'ai-website-assistant' ),
		env: __(
			"Key set in the assistant server's .env file.",
			'ai-website-assistant'
		),
	};
	let origin = __( 'No key yet.', 'ai-website-assistant' );
	if ( needsAddress ) {
		origin = __( 'Enter the API address first.', 'ai-website-assistant' );
	} else if ( source ) {
		origin = SOURCES[ source ];
	}
	return (
		<div style={ { margin: '12px 0' } }>
			<div className="aiwa-toolbar">
				<TextControl
					__nextHasNoMarginBottom
					__next40pxDefaultSize
					type="password"
					autoComplete="off"
					label={
						provider === 'openai_compatible'
							? __(
									'API key (if the provider needs one)',
									'ai-website-assistant'
							  )
							: __( 'API key', 'ai-website-assistant' )
					}
					value={ key }
					disabled={ needsAddress }
					placeholder={
						source
							? __(
									'•••••••• (enter a new key to replace it)',
									'ai-website-assistant'
							  )
							: __(
									"Paste the provider's API key",
									'ai-website-assistant'
							  )
					}
					onChange={ setKey }
				/>
				<Button
					variant="secondary"
					disabled={ ! key.trim() || saving || needsAddress }
					onClick={ () => save( key.trim() ) }
				>
					{ __( 'Save key', 'ai-website-assistant' ) }
				</Button>
				{ source === 'admin' && (
					<Button
						variant="tertiary"
						isDestructive
						disabled={ saving }
						onClick={ () => save( '' ) }
					>
						{ __( 'Remove saved key', 'ai-website-assistant' ) }
					</Button>
				) }
			</div>
			<p className="aiwa-muted">
				{ origin }{ ' ' }
				{ __(
					'Keys are stored on the assistant server, one per provider, and never shown again.',
					'ai-website-assistant'
				) }
				{ message && <strong> { message }</strong> }
			</p>
		</div>
	);
}

const MAX_RULES_CHARS = 3000;

/**
 * Business rules, with an AI draft written from the indexed website and PDFs. The draft is only applied
 * to the field when the manager chooses to, and saved with the other settings.
 */
function BusinessRulesCard( { value, organizationName, onChange } ) {
	const [ drafting, setDrafting ] = useState( false );
	const [ draft, setDraft ] = useState( null );
	const [ message, setMessage ] = useState( null );
	const combined = value.trim()
		? `${ value.trim() }\n${ draft?.rules ?? '' }`
		: draft?.rules ?? '';

	async function generate() {
		setDrafting( true );
		setMessage( null );
		try {
			setDraft(
				await call( 'settings/draft-rules', {
					method: 'POST',
					data: { organization_name: organizationName },
				} )
			);
		} catch ( err ) {
			setMessage( { status: 'error', text: err.message } );
		} finally {
			setDrafting( false );
		}
	}

	function apply( rules ) {
		onChange( rules );
		setDraft( null );
		setMessage( {
			status: 'success',
			text: __(
				'Draft copied into the rules. Review it, then save the settings.',
				'ai-website-assistant'
			),
		} );
	}

	return (
		<Card style={ { marginBottom: 16 } }>
			<CardHeader>
				<strong>
					{ __( 'Business rules', 'ai-website-assistant' ) }
				</strong>
				<Button
					variant="secondary"
					onClick={ generate }
					isBusy={ drafting }
					disabled={ drafting }
				>
					{ drafting
						? __( 'Reading your website…', 'ai-website-assistant' )
						: __( 'Draft with AI', 'ai-website-assistant' ) }
				</Button>
			</CardHeader>
			<CardBody>
				{ message && (
					<Notice
						status={ message.status }
						onRemove={ () => setMessage( null ) }
					>
						{ message.text }
					</Notice>
				) }
				<TextareaControl
					__nextHasNoMarginBottom
					help={ sprintf(
						/* translators: 1: characters used, 2: maximum */
						__(
							'Rules specific to your business, one per line, followed as strictly as the core rules. For example: "Never quote a price for custom orders: suggest the contact form." (%1$d / %2$d characters)',
							'ai-website-assistant'
						),
						value.length,
						MAX_RULES_CHARS
					) }
					rows={ Math.min(
						14,
						Math.max( 4, value.split( '\n' ).length + 1 )
					) }
					maxLength={ MAX_RULES_CHARS }
					placeholder={ __(
						'One rule per line',
						'ai-website-assistant'
					) }
					value={ value }
					onChange={ onChange }
				/>
				{ drafting && (
					<p className="aiwa-muted">
						{ __(
							'The AI model is reading your website pages and documents. This takes up to a minute.',
							'ai-website-assistant'
						) }
					</p>
				) }
				{ draft && (
					<div className="aiwa-draft">
						<p>
							{ sprintf(
								/* translators: 1: model, 2: number of website entries, 3: number of documents */
								__(
									'Draft by %1$s from %2$d website entries and %3$d documents. Check every rule before using it: the assistant follows them strictly, and the AI can misread your content.',
									'ai-website-assistant'
								),
								draft.model,
								draft.pages,
								draft.documents
							) }
						</p>
						<div className="aiwa-pre">{ draft.rules }</div>
						<div className="aiwa-toolbar">
							<Button
								variant="primary"
								onClick={ () => apply( draft.rules ) }
							>
								{ value.trim()
									? __(
											'Replace my rules',
											'ai-website-assistant'
									  )
									: __(
											'Use these rules',
											'ai-website-assistant'
									  ) }
							</Button>
							{ value.trim() && (
								<Button
									variant="secondary"
									disabled={
										combined.length > MAX_RULES_CHARS
									}
									onClick={ () => apply( combined ) }
								>
									{ __(
										'Add to my rules',
										'ai-website-assistant'
									) }
								</Button>
							) }
							<Button
								variant="tertiary"
								disabled={ drafting }
								onClick={ generate }
							>
								{ __( 'Try again', 'ai-website-assistant' ) }
							</Button>
							<Button
								variant="tertiary"
								onClick={ () => setDraft( null ) }
							>
								{ __( 'Discard', 'ai-website-assistant' ) }
							</Button>
						</div>
					</div>
				) }
			</CardBody>
		</Card>
	);
}

/** Token limits (input + output), 0 = no limit. Saved with the other settings. */
function UsageLimitsCard( { value, onChange } ) {
	const { data: stats } = useData( 'stats', { days: 1 } );
	const used = stats?.limits;
	const LIMITS = [
		{
			key: 'visitor_daily_tokens',
			label: __( 'Per visitor, per day', 'ai-website-assistant' ),
			help: __(
				'Tokens one visitor can use in a day (counted by IP address, in memory only: starts again if the server restarts).',
				'ai-website-assistant'
			),
		},
		{
			key: 'platform_daily_tokens',
			label: __( 'Whole website, per day', 'ai-website-assistant' ),
			help: __(
				'All visitors together, per day (UTC).',
				'ai-website-assistant'
			),
		},
		{
			key: 'platform_monthly_tokens',
			label: __( 'Whole website, per month', 'ai-website-assistant' ),
			help: __(
				'All visitors together, per calendar month (UTC).',
				'ai-website-assistant'
			),
		},
	];
	const num = ( v ) => ( v ?? 0 ).toLocaleString();

	return (
		<Card style={ { marginBottom: 16 } }>
			<CardHeader>
				<strong>
					{ __( 'Usage limits', 'ai-website-assistant' ) }
				</strong>
			</CardHeader>
			<CardBody>
				<p className="aiwa-muted">
					{ __(
						'Caps on tokens (input + output) to keep AI API bills under control. 0 = no limit. When a limit is reached, visitors get the message below instead of an answer, and no model is called. The answer that crosses a limit is still finished.',
						'ai-website-assistant'
					) }
				</p>
				<div className="aiwa-grid-3">
					{ LIMITS.map( ( { key, label, help } ) => (
						<TextControl
							key={ key }
							__nextHasNoMarginBottom
							__next40pxDefaultSize
							type="number"
							min={ 0 }
							step={ 1000 }
							label={ label }
							help={ help }
							value={ String( value[ key ] ) }
							onChange={ ( v ) =>
								onChange( {
									...value,
									[ key ]: Math.max(
										0,
										Math.floor( Number( v ) || 0 )
									),
								} )
							}
						/>
					) ) }
				</div>
				{ used && (
					<p>
						{ sprintf(
							/* translators: 1: tokens used today, 2: tokens used this month */
							__(
								'Used so far: %1$s tokens today, %2$s this month.',
								'ai-website-assistant'
							),
							num( used.today.used ),
							num( used.month.used )
						) }
					</p>
				) }
				<p>
					<strong>
						{ __(
							'Message when a limit is reached',
							'ai-website-assistant'
						) }
					</strong>
				</p>
				<div className="aiwa-grid-3">
					{ LANGS.map( ( { code, label } ) => (
						<TextareaControl
							key={ code }
							__nextHasNoMarginBottom
							label={ label }
							dir={ code === 'ar' ? 'rtl' : 'ltr' }
							rows={ 3 }
							maxLength={ 500 }
							value={ value.message[ code ] }
							onChange={ ( v ) =>
								onChange( {
									...value,
									message: { ...value.message, [ code ]: v },
								} )
							}
						/>
					) ) }
				</div>
			</CardBody>
		</Card>
	);
}

import {
	Button,
	Card,
	CardBody,
	CardHeader,
	Notice,
	SelectControl,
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

const OVH_AI_ENDPOINTS = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1';

const PROVIDERS = [
	{
		id: 'local',
		title: __( 'Self-hosted', 'ai-website-assistant' ),
		description: __(
			"A model on the assistant's server (Ollama). Questions never leave your server; fixed monthly cost.",
			'ai-website-assistant'
		),
		suggestions: [],
	},
	{
		id: 'anthropic',
		title: __( 'Anthropic (Claude)', 'ai-website-assistant' ),
		description: __(
			"Claude models through Anthropic's API. Billed per message.",
			'ai-website-assistant'
		),
		suggestions: [
			'claude-haiku-5-5',
			'claude-sonnet-5-5',
			'claude-opus-5-5',
		],
	},
	{
		id: 'openai',
		title: __( 'OpenAI', 'ai-website-assistant' ),
		description: __(
			"GPT models through OpenAI's API. Billed per message.",
			'ai-website-assistant'
		),
		suggestions: [ 'gpt-6-luna', 'gpt-5.4-mini', 'gpt-6.1-sol' ],
	},
	{
		id: 'openai_compatible',
		title: __( 'Other compatible API', 'ai-website-assistant' ),
		description: __(
			'Any OpenAI-compatible API, e.g. OVHcloud AI Endpoints (open models, hosted in Europe).',
			'ai-website-assistant'
		),
		suggestions: [
			'gpt-oss-120b',
			'Meta-Llama-3_3-70B-Instruct',
			'Qwen3.6-27B',
			'Mistral-Small-3.2-24B-Instruct-2506',
		],
	},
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

function ModelCard( { value, onChange } ) {
	const { data: options, error, reload } = useData( 'models' );
	const [ test, setTest ] = useState( null );
	const [ testing, setTesting ] = useState( false );
	const provider =
		PROVIDERS.find( ( p ) => p.id === value.provider ) ?? PROVIDERS[ 0 ];
	const update = ( patch ) => {
		setTest( null );
		onChange( { ...value, ...patch } );
	};

	function pick( id ) {
		if ( id === value.provider ) {
			return;
		}
		update( {
			provider: id,
			model:
				id === 'local'
					? ''
					: PROVIDERS.find( ( p ) => p.id === id )
							?.suggestions[ 0 ] ?? '',
			base_url:
				id === 'openai_compatible'
					? value.base_url ?? OVH_AI_ENDPOINTS
					: null,
		} );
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

	const local = options?.local_models ?? [];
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
				{ options?.local_available === false && (
					<Notice status="warning" isDismissible={ false }>
						{ __(
							"There is no self-hosted model on the assistant's server (no Ollama). Choose an AI API below, or the assistant can't answer.",
							'ai-website-assistant'
						) }
					</Notice>
				) }
				<div
					className="aiwa-providers"
					role="radiogroup"
					aria-label={ __(
						'Model provider',
						'ai-website-assistant'
					) }
				>
					{ PROVIDERS.map( ( p ) => (
						<Button
							key={ p.id }
							role="radio"
							aria-checked={ value.provider === p.id }
							disabled={
								p.id === 'local' &&
								options?.local_available === false
							}
							variant={
								value.provider === p.id
									? 'primary'
									: 'secondary'
							}
							onClick={ () => pick( p.id ) }
						>
							<strong>{ p.title }</strong>
							<small>{ p.description }</small>
						</Button>
					) ) }
				</div>

				{ value.provider === 'local' ? (
					<SelectControl
						__nextHasNoMarginBottom
						__next40pxDefaultSize
						label={ __( 'Model', 'ai-website-assistant' ) }
						value={ value.model }
						options={ [
							{
								value: '',
								label: sprintf(
									/* translators: %s: default model name */
									__(
										'Server default (%s)',
										'ai-website-assistant'
									),
									options?.default_local_model ?? '…'
								),
							},
							...local
								.filter(
									( m ) => m !== options?.default_local_model
								)
								.map( ( m ) => ( { value: m, label: m } ) ),
						] }
						onChange={ ( v ) => update( { model: v } ) }
						help={ __(
							"Models installed with Ollama on the assistant's server. A larger model must fit in the GPU's memory.",
							'ai-website-assistant'
						) }
					/>
				) : (
					<>
						<TextControl
							__nextHasNoMarginBottom
							__next40pxDefaultSize
							label={ __( 'Model', 'ai-website-assistant' ) }
							value={ value.model }
							list="aiwa-model-suggestions"
							onChange={ ( v ) => update( { model: v } ) }
							help={ __(
								'The provider\'s exact name of a chat model (not a safety "Guard" or embedding model). Use "Test this model" before saving.',
								'ai-website-assistant'
							) }
						/>
						<datalist id="aiwa-model-suggestions">
							{ provider.suggestions.map( ( m ) => (
								<option key={ m } value={ m } />
							) ) }
						</datalist>
					</>
				) }

				{ value.provider === 'openai_compatible' && (
					<>
						<p />
						<TextControl
							__nextHasNoMarginBottom
							__next40pxDefaultSize
							type="url"
							label={ __(
								'API address (base URL)',
								'ai-website-assistant'
							) }
							value={ value.base_url ?? '' }
							placeholder={ OVH_AI_ENDPOINTS }
							onChange={ ( v ) =>
								update( { base_url: v || null } )
							}
						/>
						<Button
							variant="link"
							onClick={ () =>
								update( { base_url: OVH_AI_ENDPOINTS } )
							}
						>
							{ __(
								'Use OVHcloud AI Endpoints',
								'ai-website-assistant'
							) }
						</Button>
					</>
				) }

				{ value.provider !== 'local' && (
					<>
						<ApiKeyField
							provider={ value.provider }
							source={ options?.keys?.[ value.provider ] ?? null }
							onSaved={ reload }
						/>
						<Notice status="warning" isDismissible={ false }>
							{ sprintf(
								/* translators: %s: provider name */
								__(
									"With this option, each visitor question and the matching passages from your documents are sent to %s. Check with compliance before switching, and keep an eye on the provider's bill.",
									'ai-website-assistant'
								),
								value.provider === 'openai_compatible'
									? __(
											'that provider',
											'ai-website-assistant'
									  )
									: provider.title
							) }
						</Notice>
					</>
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

function ApiKeyField( { provider, source, onSaved } ) {
	const [ key, setKey ] = useState( '' );
	const [ saving, setSaving ] = useState( false );
	const [ message, setMessage ] = useState( null );

	async function save( apiKey ) {
		setSaving( true );
		try {
			await call( `models/keys/${ provider }`, {
				method: 'PUT',
				data: { api_key: apiKey },
			} );
			setKey( '' );
			setMessage(
				apiKey
					? __( 'API key saved.', 'ai-website-assistant' )
					: __( 'Saved API key removed.', 'ai-website-assistant' )
			);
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
							? __( 'API key (optional)', 'ai-website-assistant' )
							: __( 'API key', 'ai-website-assistant' )
					}
					value={ key }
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
					disabled={ ! key.trim() || saving }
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
				{ source
					? SOURCES[ source ]
					: __( 'No key yet.', 'ai-website-assistant' ) }{ ' ' }
				{ __(
					'Keys are stored on the assistant server and never shown again.',
					'ai-website-assistant'
				) }{ ' ' }
				{ provider === 'openai_compatible' &&
					__(
						'OVHcloud AI Endpoints also works without a key, limited to 2 requests per minute: enough to try a model, not for visitors.',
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

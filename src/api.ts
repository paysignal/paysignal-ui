import { PaySignalUiError } from './errors.js';

/**
 * How requests to the app's endpoint are made. Defaults to `fetch`; an app that needs a token on
 * the request passes its own, such as AuthStack's `authenticatedFetch`.
 */
export type Fetcher = typeof fetch;

/** What the app's checkout endpoint answers with. */
export interface CheckoutSession
{
    /** The provider's transaction (Paddle) or session (Stripe) id. */
    txn_id: string;

    /** Where to send the buyer, for providers that host their own page. Absent or null for Paddle. */
    checkout_url?: string | null;
}

/** What the app's billing endpoint answers with. */
export interface PortalSession
{
    /** The provider's customer portal, opened for this buyer. */
    portalUrl: string;
}

export function requestCheckoutSession(
    endpoint: string,
    body: Record<string, unknown>,
    fetcher?: Fetcher,
): Promise<CheckoutSession>
{
    return postJson(endpoint, body, fetcher, readCheckoutSession);
}

export function requestPortalSession(
    endpoint: string,
    body: Record<string, unknown>,
    fetcher?: Fetcher,
): Promise<PortalSession>
{
    return postJson(endpoint, body, fetcher, readPortalSession);
}

async function postJson<T>(
    endpoint: string,
    body: Record<string, unknown>,
    fetcher: Fetcher = (input, init) => fetch(input, init),
    read: (answer: unknown) => T | undefined,
): Promise<T>
{
    let response: Response;
    try
    {
        response = await fetcher(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(body),
        });
    }
    catch (cause)
    {
        throw new PaySignalUiError(`Could not reach ${endpoint}.`, { cause });
    }

    if (!response.ok)
    {
        throw new PaySignalUiError(`${endpoint} answered ${response.status}.`, { status: response.status });
    }

    let answer: unknown;
    try
    {
        answer = await response.json();
    }
    catch (cause)
    {
        throw new PaySignalUiError(`${endpoint} did not answer with JSON.`, { status: response.status, cause });
    }

    const session = read(answer);
    if (session === undefined)
    {
        throw new PaySignalUiError(`${endpoint} answered with an unexpected shape.`, { status: response.status });
    }

    return session;
}

function readCheckoutSession(answer: unknown): CheckoutSession | undefined
{
    if (!isRecord(answer) || typeof answer.txn_id !== 'string' || answer.txn_id === '') return undefined;

    const checkoutUrl = answer.checkout_url;
    if (checkoutUrl !== undefined && checkoutUrl !== null && typeof checkoutUrl !== 'string') return undefined;

    return { txn_id: answer.txn_id, checkout_url: checkoutUrl };
}

function readPortalSession(answer: unknown): PortalSession | undefined
{
    if (!isRecord(answer) || typeof answer.portalUrl !== 'string' || answer.portalUrl === '') return undefined;

    return { portalUrl: answer.portalUrl };
}

function isRecord(value: unknown): value is Record<string, unknown>
{
    return typeof value === 'object' && value !== null;
}

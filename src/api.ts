import { PaySignalUiError } from './errors.js';

/**
 * How long the app's endpoint has to answer, its body included. A hung endpoint would otherwise
 * leave a button disabled for good, and `<paysignal-manage>`'s blank tab open.
 */
export const REQUEST_TIMEOUT_MS = 20_000;

/**
 * How requests to the app's endpoint are made. Defaults to `fetch`; an app that needs a token on
 * the request passes its own, such as AuthStack's `authenticatedFetch`. It gets the request's
 * `signal`, which aborts at the time limit; one that ignores it is given up on all the same.
 */
export type Fetcher = typeof fetch;

/**
 * What the app's checkout endpoint answers with: what a PaySignal backend SDK's create-checkout returns,
 * as it serialises it (`CheckoutSession` in the spec).
 */
export interface CheckoutSession
{
    /** The provider's transaction (Paddle) or session (Stripe) id. */
    transactionId: string;

    /** Where to send the buyer, for providers that host their own page. Absent or null for Paddle. */
    checkoutUrl?: string | null;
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
    const deadline = AbortSignal.timeout(REQUEST_TIMEOUT_MS);

    let response: Response;
    try
    {
        response = await beforeDeadline(fetcher(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(body),
            signal: deadline,
        }), deadline);
    }
    catch (cause)
    {
        if (deadline.aborted) throw timedOut(endpoint, cause);
        throw new PaySignalUiError(`Could not reach ${endpoint}.`, { cause });
    }

    if (!response.ok)
    {
        throw new PaySignalUiError(`${endpoint} answered ${response.status}.`, { status: response.status });
    }

    let answer: unknown;
    try
    {
        answer = await beforeDeadline(response.json(), deadline);
    }
    catch (cause)
    {
        if (deadline.aborted) throw timedOut(endpoint, cause);
        throw new PaySignalUiError(`${endpoint} did not answer with JSON.`, { status: response.status, cause });
    }

    const session = read(answer);
    if (session === undefined)
    {
        throw new PaySignalUiError(`${endpoint} answered with an unexpected shape.`, { status: response.status });
    }

    return session;
}

/**
 * Settles with `work`, or fails with the deadline's reason once it passes, whichever comes first.
 * The signal alone isn't enough: a fetcher may not pass it on.
 */
function beforeDeadline<T>(work: Promise<T>, deadline: AbortSignal): Promise<T>
{
    if (deadline.aborted) return Promise.reject(deadline.reason);

    return new Promise<T>((resolve, reject) =>
    {
        const giveUp = (): void => reject(deadline.reason);
        deadline.addEventListener('abort', giveUp, { once: true });
        work.then(resolve, reject).finally(() => deadline.removeEventListener('abort', giveUp));
    });
}

/**
 * A timeout has no status, even when the headers came in time and only the body was late: the
 * status is for telling the endpoint's refusals apart, and a late body is no refusal.
 */
function timedOut(endpoint: string, cause: unknown): PaySignalUiError
{
    return new PaySignalUiError(`${endpoint} did not answer within ${REQUEST_TIMEOUT_MS / 1000} seconds.`, { cause });
}

function readCheckoutSession(answer: unknown): CheckoutSession | undefined
{
    if (!isRecord(answer) || typeof answer.transactionId !== 'string' || answer.transactionId === '') return undefined;

    const checkoutUrl = answer.checkoutUrl;
    if (checkoutUrl !== undefined && checkoutUrl !== null && typeof checkoutUrl !== 'string') return undefined;

    return { transactionId: answer.transactionId, checkoutUrl };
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

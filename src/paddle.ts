import { PaySignalUiError } from './errors.js';

const PADDLE_SCRIPT = 'https://cdn.paddle.com/paddle/v2/paddle.js';

/** The part of Paddle.js this package uses. */
export interface PaddleGlobal
{
    Environment: { set(environment: string): void };
    Initialize(options: { token: string; eventCallback: (event: { name?: string }) => void }): void;
    Checkout: { open(options: { transactionId: string; settings?: { successUrl: string } }): void };
}

declare global
{
    interface Window
    {
        Paddle?: PaddleGlobal;
    }
}

export interface PaddleCheckoutOptions
{
    /** Paddle's client-side token. Public by design; it only lets the page open checkouts. */
    clientToken: string;

    /** Whether the token and transaction belong to Paddle's sandbox. */
    sandbox: boolean;

    transactionId: string;

    /** Where the buyer goes after paying, if a trustworthy one could be built. */
    returnUrl: string | undefined;
}

export interface PaddleCheckoutHooks
{
    /** The buyer paid and there is somewhere to send them. */
    onReturn(url: string): void;

    /** The buyer paid and there is nowhere to send them. */
    onCompletedWithoutReturn(): void;

    /** The buyer closed the overlay without paying. */
    onDismissed(): void;
}

let loading: Promise<PaddleGlobal> | undefined;

/**
 * Paddle.js, loaded from Paddle's CDN the first time it is asked for. Only the checkout page
 * needs it, so an origin that merely has a button never loads it.
 *
 * @throws PaySignalUiError when the script cannot be loaded.
 */
export function loadPaddle(): Promise<PaddleGlobal>
{
    if (window.Paddle) return Promise.resolve(window.Paddle);

    loading ??= new Promise<PaddleGlobal>((resolve, reject) =>
    {
        const script = document.createElement('script');
        script.src = PADDLE_SCRIPT;
        script.async = true;
        script.onload = () =>
        {
            if (window.Paddle)
            {
                resolve(window.Paddle);
                return;
            }
            loading = undefined;
            reject(new PaySignalUiError('Paddle.js loaded but did not define Paddle.'));
        };
        script.onerror = () =>
        {
            loading = undefined;
            script.remove();
            reject(new PaySignalUiError('Paddle.js could not be loaded.'));
        };
        document.head.append(script);
    });

    return loading;
}

/** Opens the Paddle overlay for a transaction and reports how the buyer leaves it. */
export function openPaddleCheckout(
    paddle: PaddleGlobal,
    options: PaddleCheckoutOptions,
    hooks: PaddleCheckoutHooks,
): void
{
    if (options.sandbox) paddle.Environment.set('sandbox');

    let completed = false;

    paddle.Initialize({
        token: options.clientToken,
        eventCallback: (event) =>
        {
            if (event.name === 'checkout.completed')
            {
                completed = true;
                // Drive the return ourselves rather than trusting settings.successUrl below. A
                // checkout opened for an existing transaction may take its settings from that
                // transaction instead of from this call, and a buyer who has just paid must never
                // be left sitting on this page.
                if (options.returnUrl) hooks.onReturn(options.returnUrl);
                else hooks.onCompletedWithoutReturn();
                return;
            }

            // Backing out returns to wherever the buyer came from. After a completed payment the
            // return above owns the navigation, and going back would undo it.
            if (event.name === 'checkout.closed' && !completed) hooks.onDismissed();
        },
    });

    paddle.Checkout.open(
        options.returnUrl
            ? { transactionId: options.transactionId, settings: { successUrl: options.returnUrl } }
            : { transactionId: options.transactionId },
    );
}

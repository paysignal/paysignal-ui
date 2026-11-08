import { LitElement, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { PaySignalUiError } from '../errors.js';
import { loadPaddle, openPaddleCheckout, tokenEnvironment, type PaddleCheckout } from '../paddle.js';
import { buildReturnUrl, transactionIdFrom } from '../urls.js';

// A bare `sandbox` attribute means true, and so does "true": the deploy step substitutes the text
// true or false for a placeholder, and Lit's own boolean handling would read "false" as present.
// With no attribute it stays unset, and the client token alone decides.
const booleanText = {
    fromAttribute: (value: string | null): boolean | undefined => value === null ? undefined : value === '' || value === 'true',
};

/**
 * The checkout page itself, for Paddle: the page the buyer lands on after `<paysignal-buy>`. It
 * reads the transaction from the URL, loads Paddle.js, opens the overlay, and on payment goes to
 * `return-url`. When the buyer closes the overlay without paying, it says so with a button that
 * reopens it, and goes back when there is a page to go back to.
 *
 * It renders nothing until `client-token` is set, so a framework that sets it after the first
 * render gets the page and nothing else. Set but empty, it says the link is invalid rather than
 * showing a blank page.
 *
 * @fires paysignal-navigate - Before the component navigates. `detail` is `{ url, replace }`;
 *   cancel it to handle navigation yourself, for instance with a router.
 * @fires paysignal-dismissed - When the buyer closes the overlay without paying.
 *   Cancel it to stop the component going back.
 * @fires paysignal-error - When a step fails. `detail` is `{ message, error }`.
 */
@customElement('paysignal-checkout')
export class PaySignalCheckout extends LitElement
{
    /**
     * Paddle's client-side token. Its `test_` or `live_` prefix says whether the checkout is in
     * Paddle's sandbox.
     */
    @property({ attribute: 'client-token' }) accessor clientToken: string | undefined = undefined;

    /**
     * Optional: whether the page expects a sandbox token. A token from the other environment is
     * refused as an invalid link, since Paddle.js would refuse it too.
     */
    @property({ converter: booleanText }) accessor sandbox: boolean | undefined = undefined;

    /**
     * Where the buyer goes after paying. Must start with `https://`, may contain `{product}`
     * (filled from the page's `?product=` when that is a slug), and gets `?_ptxn=` appended. Fixed
     * when the page is deployed, never taken from the query string.
     */
    @property({ attribute: 'return-url' }) accessor returnUrl: string | undefined = undefined;

    /** Shown when the buyer has paid but no return URL could be built. */
    @property({ attribute: 'complete-message' }) accessor completeMessage = 'Payment complete.';

    @state() private accessor _status: string | undefined = undefined;
    @state() private accessor _error: string | undefined = undefined;
    @state() private accessor _closed = false;

    @query('.paysignal-checkout__button') private accessor _button: HTMLButtonElement | null = null;

    private _started = false;
    private _checkout: PaddleCheckout | undefined = undefined;

    override createRenderRoot(): HTMLElement
    {
        return this;
    }

    override updated(): void
    {
        if (this.clientToken === undefined || this._started) return;
        this._started = true;
        void this.run();
    }

    override render()
    {
        if (this.clientToken === undefined) return nothing;

        return this._closed
            ? html`
                <p class="paysignal-checkout__status" role="status">Checkout closed.</p>
                <button type="button" class="paysignal-checkout__button" @click=${this.reopen}>Reopen checkout</button>
            `
            : html`
                <p class="paysignal-checkout__status" role="status">${this._error ?? this._status ?? 'Starting checkout…'}</p>
            `;
    }

    private async run(): Promise<void>
    {
        // This runs from updated, and changing state there would ask for a second update inside
        // the first. Waiting for the first to finish avoids that.
        await this.updateComplete;

        const search = window.location.search;
        const transactionId = transactionIdFrom(search);
        const clientToken = this.clientToken;
        if (!transactionId || !clientToken)
        {
            this._error = 'Invalid checkout link.';
            return;
        }

        const environment = tokenEnvironment(clientToken);
        if (!environment)
        {
            this.fail('Invalid checkout link.', new PaySignalUiError('The client token starts with neither test_ nor live_.'));
            return;
        }

        const sandbox = environment === 'sandbox';
        if (this.sandbox !== undefined && this.sandbox !== sandbox)
        {
            this.fail('Invalid checkout link.', new PaySignalUiError(`The client token is a ${environment} token, but sandbox is ${this.sandbox}.`));
            return;
        }

        let paddle;
        try
        {
            paddle = await loadPaddle();
        }
        catch (error)
        {
            this.fail('Could not load the payment form. Reload to try again.', error);
            return;
        }

        const returnUrl = buildReturnUrl(this.returnUrl, new URLSearchParams(search).get('product') ?? undefined, transactionId);

        this._checkout = openPaddleCheckout(
            paddle,
            { clientToken, sandbox, transactionId, returnUrl },
            {
                onReturn: (url) => this.navigate(url, true),
                onCompletedWithoutReturn: () =>
                {
                    this._status = this.completeMessage;
                },
                onDismissed: () => this.dismissed(),
            },
        );
    }

    private dismissed(): void
    {
        // Shown even when going back: going back may not leave the page, and a buyer who comes
        // forward to it again finds a way back in rather than "Starting checkout…".
        this._closed = true;

        void this.focusReopen();

        const goBack = this.dispatchEvent(new CustomEvent('paysignal-dismissed', {
            bubbles: true,
            composed: true,
            cancelable: true,
        }));
        // A page opened in a new tab, or from a link in an email, has a history of one entry and
        // nowhere to go back to. The Navigation API's canGoBack can't stand in for this: it counts
        // only same-origin entries, and the page that sent the buyer here is usually on another.
        if (goBack && window.history.length > 1) window.history.back();
    }

    private async focusReopen(): Promise<void>
    {
        // The overlay took the focus with it; the reopen button is what a keyboard user wants next.
        await this.updateComplete;
        this._button?.focus();
    }

    private reopen(): void
    {
        this._closed = false;
        this._checkout?.reopen();
    }

    private navigate(url: string, replace: boolean): void
    {
        const proceed = this.dispatchEvent(new CustomEvent('paysignal-navigate', {
            bubbles: true,
            composed: true,
            cancelable: true,
            detail: { url, replace },
        }));
        if (!proceed) return;

        if (replace) window.location.replace(url);
        else window.location.assign(url);
    }

    private fail(message: string, error: unknown): void
    {
        this._error = message;
        this.dispatchEvent(new CustomEvent('paysignal-error', {
            bubbles: true,
            composed: true,
            detail: { message, error },
        }));
    }
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-checkout': PaySignalCheckout;
    }
}

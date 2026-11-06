import { LitElement, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { requestCheckoutSession, type Fetcher } from '../api.js';
import { PaySignalUiError } from '../errors.js';
import { loadPaddle, openPaddleCheckout, tokenEnvironment, type PaddleCheckout } from '../paddle.js';
import { buildReturnUrl, checkoutTarget, transactionIdFrom } from '../urls.js';

// A bare `sandbox` attribute means true, and so does "true": the deploy step substitutes the text
// true or false for a placeholder, and Lit's own boolean handling would read "false" as present.
// With no attribute it stays unset, and the client token alone decides.
const booleanText = {
    fromAttribute: (value: string | null): boolean | undefined => value === null ? undefined : value === '' || value === 'true',
};

type Mode = 'button' | 'page';

/**
 * Starts a purchase. It has two modes: button mode when `plan` is set, page mode when
 * `client-token` is set instead. Until one of them is, it renders nothing, so a framework that
 * sets `plan` after the first render gets a button and nothing else.
 *
 * **Button mode** (`plan` set) renders a button. On click it POSTs `{ plan, ...body }` to
 * `endpoint`, which is the app's own route, expects `{ txn_id, checkout_url }` back, and sends the
 * buyer to `checkout-url` (with `?txn_id=`, and `&product=` when `product` is set) or, with no
 * `checkout-url`, to the returned `checkout_url`.
 *
 * **Page mode** (`client-token` set, no `plan`) is the checkout page itself, for Paddle. It reads
 * the transaction from the URL, loads Paddle.js, opens the overlay, and on payment goes to
 * `return-url`. When the buyer closes the overlay without paying, it says so with a button that
 * reopens it, and goes back when there is a page to go back to.
 *
 * @fires paysignal-navigate - Before the component navigates. `detail` is `{ url, replace }`;
 *   cancel it to handle navigation yourself, for instance with a router.
 * @fires paysignal-dismissed - Page mode, when the buyer closes the overlay without paying.
 *   Cancel it to stop the component going back.
 * @fires paysignal-error - When a step fails. `detail` is `{ message, error }`.
 */
@customElement('paysignal-checkout')
export class PaySignalCheckout extends LitElement
{
    /** Button mode: the app's route that creates the transaction. */
    @property() accessor endpoint: string | undefined = undefined;

    /** Button mode: what is being bought. Its presence is what selects button mode. */
    @property() accessor plan: string | undefined = undefined;

    /** Button mode: the button's text. */
    @property() accessor label = 'Buy';

    /** Button mode: the checkout page to send the buyer to, when the provider has none of its own. */
    @property({ attribute: 'checkout-url' }) accessor checkoutUrl: string | undefined = undefined;

    /** Button mode: passed to the checkout page as `?product=`. */
    @property() accessor product: string | undefined = undefined;

    /**
     * Page mode: Paddle's client-side token. Its presence, with no `plan`, is what selects page
     * mode, and its `test_` or `live_` prefix says whether the checkout is in Paddle's sandbox.
     */
    @property({ attribute: 'client-token' }) accessor clientToken: string | undefined = undefined;

    /**
     * Page mode, optional: whether the page expects a sandbox token. A token from the other
     * environment is refused as an invalid link, since Paddle.js would refuse it too.
     */
    @property({ converter: booleanText }) accessor sandbox: boolean | undefined = undefined;

    /**
     * Page mode: where the buyer goes after paying. Must start with `https://`, may contain
     * `{product}` (filled from the page's `?product=` when that is a slug), and gets `?_ptxn=`
     * appended. Fixed when the page is deployed, never taken from the query string.
     */
    @property({ attribute: 'return-url' }) accessor returnUrl: string | undefined = undefined;

    /** Page mode: shown when the buyer has paid but no return URL could be built. */
    @property({ attribute: 'complete-message' }) accessor completeMessage = 'Payment complete.';

    /** Button mode: extra fields sent with the plan. */
    @property({ attribute: false }) accessor body: Record<string, unknown> | undefined = undefined;

    /** Button mode: how requests are made, when the endpoint needs more than a cookie. */
    @property({ attribute: false }) accessor fetcher: Fetcher | undefined = undefined;

    @state() private accessor _busy = false;
    @state() private accessor _status: string | undefined = undefined;
    @state() private accessor _error: string | undefined = undefined;
    @state() private accessor _closed = false;

    @query('.paysignal-checkout__button') private accessor _button: HTMLButtonElement | null = null;

    private _renderedMode: Mode | undefined = undefined;
    private _pageStarted = false;
    private _checkout: PaddleCheckout | undefined = undefined;

    override createRenderRoot(): HTMLElement
    {
        return this;
    }

    private get mode(): Mode | undefined
    {
        if (this.plan) return 'button';
        // Present but empty is still page mode, so a deploy that left the token out says the link
        // is invalid rather than showing a blank page.
        if (this.clientToken !== undefined) return 'page';
        return undefined;
    }

    override willUpdate(): void
    {
        // What one mode said doesn't belong to the other.
        if (this.mode === this._renderedMode) return;
        this._renderedMode = this.mode;
        this._error = undefined;
    }

    override updated(): void
    {
        if (this.mode !== 'page' || this._pageStarted) return;
        this._pageStarted = true;
        void this.runPage();
    }

    override render()
    {
        switch (this.mode)
        {
            case 'button': return this.renderButton();
            case 'page': return this.renderPage();
            default: return nothing;
        }
    }

    private renderButton()
    {
        return html`
            <button
                type="button"
                class="paysignal-checkout__button"
                ?disabled=${this._busy}
                aria-busy=${this._busy ? 'true' : 'false'}
                @click=${this.handleClick}
            >${this.label}</button>
            ${this._error
                ? html`
                    <p class="paysignal-checkout__error" role="alert">${this._error}</p>
                `
                : nothing
            }
        `;
    }

    private renderPage()
    {
        return this._closed
            ? html`
                <p class="paysignal-checkout__status" role="status">Checkout closed.</p>
                <button type="button" class="paysignal-checkout__button" @click=${this.reopen}>Reopen checkout</button>
            `
            : html`
                <p class="paysignal-checkout__status" role="status">${this._error ?? this._status ?? 'Starting checkout…'}</p>
            `;
    }

    private async handleClick(): Promise<void>
    {
        if (this._busy) return;

        if (!this.endpoint)
        {
            this.fail('Checkout is not available.', new PaySignalUiError('The endpoint attribute is not set.'));
            return;
        }

        this._busy = true;
        this._error = undefined;
        try
        {
            // The plan attribute wins over a plan in body: it is what the button says it buys.
            const session = await requestCheckoutSession(this.endpoint, { ...this.body, plan: this.plan }, this.fetcher);
            this.navigate(checkoutTarget(session, this.checkoutUrl, this.product, window.location.href), false);
        }
        catch (error)
        {
            this.fail('Could not start checkout. Try again.', error);
        }
        finally
        {
            // Reset even after navigating: a buyer who comes back from the provider's page through
            // the browser's history is shown this page as it was left.
            this._busy = false;
        }
    }

    private async runPage(): Promise<void>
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

        const goBack = this.dispatchEvent(new CustomEvent('paysignal-dismissed', {
            bubbles: true,
            composed: true,
            cancelable: true,
        }));
        if (goBack && canGoBack()) window.history.back();
        else void this.focusReopen();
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

/**
 * Whether going back would leave this page. One opened in a new tab, or from a link in an email,
 * has nowhere to go. The Navigation API knows; without it, a history of one entry means that.
 */
function canGoBack(): boolean
{
    const navigation = (window as unknown as { navigation?: { canGoBack?: boolean } }).navigation;
    return navigation?.canGoBack ?? window.history.length > 1;
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-checkout': PaySignalCheckout;
    }
}

import { LitElement, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { requestCheckoutSession, type Fetcher } from '../api.js';
import { PaySignalUiError } from '../errors.js';
import { loadPaddle, openPaddleCheckout } from '../paddle.js';
import { buildReturnUrl, checkoutTarget, transactionIdFrom } from '../urls.js';

// A bare `sandbox` attribute means true, and so does "true": the deploy step substitutes the text
// true or false for a placeholder, and Lit's own boolean handling would read "false" as present.
const booleanText = {
    fromAttribute: (value: string | null): boolean => value === '' || value === 'true',
};

/**
 * Starts a purchase. It has two modes, chosen by whether `plan` is set.
 *
 * **Button mode** (`plan` set) renders a button. On click it POSTs `{ plan, ...body }` to
 * `endpoint`, which is the app's own route, expects `{ txn_id, checkout_url }` back, and sends the
 * buyer to `checkout-url` (with `?txn_id=`, and `&product=` when `product` is set) or, with no
 * `checkout-url`, to the returned `checkout_url`.
 *
 * **Page mode** (no `plan`) is the checkout page itself, for Paddle. It reads the transaction from
 * the URL, loads Paddle.js, opens the overlay, and on payment goes to `return-url`.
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

    /** Page mode: Paddle's client-side token. */
    @property({ attribute: 'client-token' }) accessor clientToken: string | undefined = undefined;

    /** Page mode: whether the transaction is in Paddle's sandbox. */
    @property({ converter: booleanText }) accessor sandbox = false;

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

    override createRenderRoot(): HTMLElement
    {
        return this;
    }

    override firstUpdated(): void
    {
        if (!this.plan) void this.runPage();
    }

    override render()
    {
        return this.plan ? this.renderButton() : this.renderPage();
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
        return html`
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
        // This runs from firstUpdated, and changing state there would ask for a second update
        // inside the first. Waiting for the first to finish avoids that.
        await this.updateComplete;

        const search = window.location.search;
        const transactionId = transactionIdFrom(search);
        if (!transactionId || !this.clientToken)
        {
            this._error = 'Invalid checkout link.';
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

        openPaddleCheckout(
            paddle,
            { clientToken: this.clientToken, sandbox: this.sandbox, transactionId, returnUrl },
            {
                onReturn: (url) => this.navigate(url, true),
                onCompletedWithoutReturn: () =>
                {
                    this._status = this.completeMessage;
                },
                onDismissed: () =>
                {
                    const goBack = this.dispatchEvent(new CustomEvent('paysignal-dismissed', {
                        bubbles: true,
                        composed: true,
                        cancelable: true,
                    }));
                    if (goBack) window.history.back();
                },
            },
        );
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

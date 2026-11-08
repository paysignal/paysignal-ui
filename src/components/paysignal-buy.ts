import { LitElement, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { requestCheckoutSession, type Fetcher } from '../api.js';
import { PaySignalUiError } from '../errors.js';
import { checkoutTarget } from '../urls.js';

/**
 * A buy button, for a pricing page. On click it POSTs `{ item, ...body }` to `endpoint`, which is
 * the app's own route, expects `{ transactionId, checkoutUrl }` back (what a backend SDK's
 * create-checkout returns), and sends the buyer to `checkout-url` (with `?txn_id=`, and
 * `&product=` when `product` is set) or, with no `checkout-url`, to the returned `checkoutUrl`.
 *
 * The page the buyer lands on is `<paysignal-checkout>`.
 *
 * @fires paysignal-navigate - Before the component navigates. `detail` is `{ url, replace }`;
 *   cancel it to handle navigation yourself, for instance with a router.
 * @fires paysignal-error - When a step fails. `detail` is `{ message, error }`.
 */
@customElement('paysignal-buy')
export class PaySignalBuy extends LitElement
{
    /** The app's route that creates the transaction. */
    @property() accessor endpoint: string | undefined = undefined;

    /** What is being bought: the app's own id for it, which PaySignal never interprets. */
    @property() accessor item: string | undefined = undefined;

    /** The button's text. */
    @property() accessor label = 'Buy';

    /** The checkout page to send the buyer to, when the provider has none of its own. */
    @property({ attribute: 'checkout-url' }) accessor checkoutUrl: string | undefined = undefined;

    /** Passed to the checkout page as `?product=`. */
    @property() accessor product: string | undefined = undefined;

    /** Extra fields sent with the item. */
    @property({ attribute: false }) accessor body: Record<string, unknown> | undefined = undefined;

    /** How requests are made, when the endpoint needs more than a cookie. */
    @property({ attribute: false }) accessor fetcher: Fetcher | undefined = undefined;

    @state() private accessor _busy = false;
    @state() private accessor _error: string | undefined = undefined;

    override createRenderRoot(): HTMLElement
    {
        return this;
    }

    override render()
    {
        // Until the item is set, nothing is rendered, so a framework that sets it after the first
        // render gets a button and nothing else.
        if (!this.item) return nothing;

        return html`
            <button
                type="button"
                class="paysignal-buy__button"
                ?disabled=${this._busy}
                aria-busy=${this._busy ? 'true' : 'false'}
                @click=${this.handleClick}
            >${this.label}</button>
            ${this._error
                ? html`
                    <p class="paysignal-buy__error" role="alert">${this._error}</p>
                `
                : nothing
            }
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
            // The item attribute wins over an item in body: it is what the button says it buys.
            const session = await requestCheckoutSession(this.endpoint, { ...this.body, item: this.item }, this.fetcher);
            this.navigate(checkoutTarget(session, this.checkoutUrl, this.product, window.location.href));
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

    private navigate(url: string): void
    {
        const proceed = this.dispatchEvent(new CustomEvent('paysignal-navigate', {
            bubbles: true,
            composed: true,
            cancelable: true,
            detail: { url, replace: false },
        }));
        if (proceed) window.location.assign(url);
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
        'paysignal-buy': PaySignalBuy;
    }
}

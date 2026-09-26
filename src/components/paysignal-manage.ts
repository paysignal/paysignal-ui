import { LitElement, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { requestPortalSession, type Fetcher } from '../api.js';
import { PaySignalUiError } from '../errors.js';
import { navigableUrl } from '../urls.js';

/**
 * A button that opens the payment provider's customer portal in a new tab. On click it POSTs
 * `body` (or `{}`) to `endpoint`, which is the app's own route, expects `{ portalUrl }` back, and
 * opens that. Renewal, cancellation, payment method, invoices and receipts are all the provider's
 * portal; what the buyer does there reaches the app as signals.
 *
 * @fires paysignal-error - When a step fails. `detail` is `{ message, error }`.
 */
@customElement('paysignal-manage')
export class PaySignalManage extends LitElement
{
    /** The app's route that opens a portal session for the signed-in buyer. */
    @property() accessor endpoint: string | undefined = undefined;

    /** The button's text. */
    @property() accessor label = 'Manage billing';

    /** Sent to the endpoint, for an app that needs to say which subscription or account. */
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
        return html`
            <button
                type="button"
                class="paysignal-manage__button"
                ?disabled=${this._busy}
                aria-busy=${this._busy ? 'true' : 'false'}
                @click=${this.handleClick}
            >${this.label}</button>
            ${this._error
                ? html`
                    <p class="paysignal-manage__error" role="alert">${this._error}</p>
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
            this.fail('Billing is not available.', new PaySignalUiError('The endpoint attribute is not set.'));
            return;
        }

        this._busy = true;
        this._error = undefined;

        // The tab is opened now, while the click still counts as a user gesture, and pointed at the
        // portal once the app has answered: a tab opened after the request is often blocked as a
        // pop-up. Clearing opener before anything else loads in it gives the same isolation as
        // noopener, which would have left no handle to navigate it with.
        const tab = window.open('', '_blank');
        if (!tab)
        {
            this._busy = false;
            this.fail(
                'Your browser blocked the new tab. Allow pop-ups for this site and try again.',
                new PaySignalUiError('window.open returned no window.'),
            );
            return;
        }
        tab.opener = null;

        try
        {
            const session = await requestPortalSession(this.endpoint, this.body ?? {}, this.fetcher);
            tab.location.replace(navigableUrl(session.portalUrl, window.location.href));
        }
        catch (error)
        {
            tab.close();
            this.fail('Could not open billing. Try again.', error);
        }
        finally
        {
            this._busy = false;
        }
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
        'paysignal-manage': PaySignalManage;
    }
}

import { LitElement, html, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { when } from 'lit/directives/when.js';
import { adminApi } from './admin-api.js';
import { adminNavigate } from './admin-router.js';
import { filterQuery } from './deliveries-filter.js';
import { providerName } from './setup-model.js';
import type { TestEventProvider, TestEventResult, TestEventsResponse } from './test-events-model.js';

type LoadState =
    | { kind: 'loading' }
    | { kind: 'loaded' }
    | { kind: 'error'; status: number };

type SendState =
    | { kind: 'idle' }
    | { kind: 'sending' }
    | { kind: 'sent'; result: TestEventResult; provider: string }
    | { kind: 'error'; status: number };

/** Fires one of the provider's own events at this app's destination, live, and shows how the delivery went. */
@customElement('paysignal-test-events-page')
export class PaySignalTestEventsPage extends LitElement
{
    @state() private accessor _load: LoadState = { kind: 'loading' };
    @state() private accessor _providers: TestEventProvider[] = [];
    @state() private accessor _send: SendState = { kind: 'idle' };

    @state() private accessor _provider = '';
    @state() private accessor _eventType = '';

    override createRenderRoot(): HTMLElement
    {
        return this;
    }

    override connectedCallback(): void
    {
        super.connectedCallback();
        void this._fetch();
    }

    private async _fetch(): Promise<void>
    {
        const result = await adminApi.getJson<TestEventsResponse>('test-events');
        if (!result.ok)
        {
            this._load = { kind: 'error', status: result.status };
            return;
        }

        this._providers = result.data.providers;
        this._provider = this._providers[0]?.provider ?? '';
        this._eventType = this._providers[0]?.eventTypes[0] ?? '';
        this._load = { kind: 'loaded' };
    }

    private async _onSubmit(e: SubmitEvent): Promise<void>
    {
        e.preventDefault();
        if (!this._provider || !this._eventType) return;

        this._send = { kind: 'sending' };

        const provider = this._provider;
        const result = await adminApi.postJson<TestEventResult>('test-events', { provider, eventType: this._eventType });

        this._send = result.ok ? { kind: 'sent', result: result.data, provider } : { kind: 'error', status: result.status };
    }

    private _onProviderChange(e: Event): void
    {
        this._provider = (e.target as HTMLSelectElement).value;
        this._eventType = this._providers.find(p => p.provider === this._provider)?.eventTypes[0] ?? '';
    }

    private _onEventTypeChange(e: Event): void
    {
        this._eventType = (e.target as HTMLSelectElement).value;
    }

    /** The event's deliveries, under the provider it was sent through. */
    private _openInDeliveries(eventId: string, provider: string): void
    {
        adminNavigate(`/deliveries?${filterQuery({ kind: 'event', value: eventId, provider })}`);
    }

    override render()
    {
        return html`
            <div class="rl-column rl-gap-l">
                <div class="rl-column rl-gap-s">
                    <h1>Send test event</h1>
                    <p class="admin-lede">
                        Fires a real, simulated event at this app's destination and shows how the delivery went — the
                        manual end-to-end check, automated. Its payload is the provider's own demo data, so it
                        usually arrives as an ordinary delivery rather than raising a signal: this proves the pipe
                        works, not the business logic behind it.
                    </p>
                </div>
                ${this._body()}
            </div>
        `;
    }

    private _body(): TemplateResult
    {
        const load = this._load;
        switch (load.kind)
        {
            case 'loading':
                return html`<p>Loading…</p>`;
            case 'error':
                return html`<p role="alert">Could not load this page${load.status ? ` (${load.status})` : ''}. Try again shortly.</p>`;
            case 'loaded':
                return this._providers.length === 0
                    ? html`<p class="admin-muted">No payment provider registered here can send a test event.</p>`
                    : html`${this._form()}${this._result()}`;
        }
    }

    private _form(): TemplateResult
    {
        const provider = this._providers.find(p => p.provider === this._provider);
        const sending = this._send.kind === 'sending';

        return html`
            <form class="admin-filter rl-row rl-gap-s" @submit=${(e: SubmitEvent) => void this._onSubmit(e)}>
                ${when(this._providers.length > 1, () => html`
                    <select aria-label="Provider" .value=${this._provider} @change=${this._onProviderChange}>
                        ${this._providers.map(p => html`<option value=${p.provider}>${providerName(p.provider)}</option>`)}
                    </select>
                `)}
                <select aria-label="Event" .value=${this._eventType} @change=${this._onEventTypeChange}>
                    ${(provider?.eventTypes ?? []).map(type => html`<option value=${type}>${type}</option>`)}
                </select>
                <button type="submit" class="admin-btn" ?disabled=${sending}>${sending ? 'Sending…' : 'Send'}</button>
            </form>
        `;
    }

    private _result(): TemplateResult
    {
        const send = this._send;
        switch (send.kind)
        {
            case 'idle':
            case 'sending':
                return html``;
            case 'error':
                return html`<p role="alert">Could not send it${send.status ? ` (${send.status})` : ''}. Try again shortly.</p>`;
            case 'sent':
                return html`
                    <div class="admin-notice rl-column rl-gap-s">
                        <strong>${send.result.ok ? 'Sent.' : 'Not sent.'}</strong>
                        <span>${send.result.detail}</span>
                        ${when(send.result.eventId, eventId => html`
                            <button type="button" class="admin-btn" @click=${() => this._openInDeliveries(eventId, send.provider)}>
                                Open in Deliveries
                            </button>
                        `)}
                    </div>
                `;
        }
    }
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-test-events-page': PaySignalTestEventsPage;
    }
}

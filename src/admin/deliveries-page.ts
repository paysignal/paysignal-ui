import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { repeat } from 'lit/directives/repeat.js';
import { when } from 'lit/directives/when.js';
import { adminApi } from './admin-api.js';
import { adminNavigate } from './admin-router.js';
import {
    describeFilter, FILTER_KINDS, filterQuery, LINK_TYPE_PATTERN, readFilter, sameFilter,
    type DeliveryFilter, type FilterKind,
} from './deliveries-filter.js';
import {
    formatTime, handlersSummary, lagText, outcomeLabel, outcomeTone, rejectionLabel,
    type DeliveriesResponse, type DeliveryEntry, type DeliveryLink,
} from './deliveries-model.js';

type LoadState =
    | { kind: 'loading' }
    | { kind: 'loaded' }
    | { kind: 'log-off' }
    | { kind: 'bad-filter' }
    | { kind: 'error'; status: number };

/** The delivery log, newest first, 25 a page, narrowed by one filter kept in the page's address. */
@customElement('paysignal-deliveries-page')
export class PaySignalDeliveriesPage extends LitElement
{
    @state() private accessor _load: LoadState = { kind: 'loading' };
    @state() private accessor _entries: DeliveryEntry[] = [];
    @state() private accessor _next: string | null = null;
    @state() private accessor _pageIndex = 0;
    @state() private accessor _filter: DeliveryFilter | undefined = undefined;
    @state() private accessor _open = new Set<string>();

    // The form's own values, apart from the applied filter until it is submitted.
    @state() private accessor _formKind: FilterKind = 'subscription';
    @state() private accessor _formValue = '';
    @state() private accessor _formLinkId = '';

    // The cursor that reached each page so far, so Previous can go back through cursors that only
    // point forward. Index 0 is always the first page's null.
    private _cursors: (string | null)[] = [null];

    // Counts the requests made, so only the latest one's answer is shown. The form and the pager stay
    // usable while a page loads: a slow answer for an earlier filter or page could otherwise arrive last
    // and show its rows under the newer one.
    private _latestRequest = 0;

    private _onPopState = (): void => { this._applyAddress(); };

    override createRenderRoot(): HTMLElement
    {
        return this;
    }

    override connectedCallback(): void
    {
        super.connectedCallback();
        window.addEventListener('popstate', this._onPopState);
        this._applyAddress(true);
    }

    override disconnectedCallback(): void
    {
        super.disconnectedCallback();
        window.removeEventListener('popstate', this._onPopState);
        this._latestRequest++;   // Whatever is still on its way is no longer wanted.
    }

    /** Takes the filter from the address and starts over from the first page when it changed. The back
     *  button and the sidebar link both come through here. */
    private _applyAddress(force = false): void
    {
        const filter = readFilter(new URLSearchParams(location.search));
        if (!force && sameFilter(filter, this._filter)) return;

        this._filter = filter;
        this._formKind = filter?.kind ?? this._formKind;
        this._formValue = filter?.value ?? '';
        this._formLinkId = filter?.linkId ?? '';
        this._cursors = [null];
        this._pageIndex = 0;
        this._open = new Set();
        void this._fetch(null);
    }

    private async _fetch(cursor: string | null): Promise<void>
    {
        const request = ++this._latestRequest;
        this._load = { kind: 'loading' };

        const params = new URLSearchParams(filterQuery(this._filter));
        if (cursor) params.set('cursor', cursor);
        const query = params.toString();

        const result = await adminApi.getJson<DeliveriesResponse>(`deliveries${query ? `?${query}` : ''}`);
        if (request !== this._latestRequest) return;

        if (!result.ok)
        {
            this._entries = [];
            this._next = null;
            this._load = result.status === 404 ? { kind: 'log-off' }
                : result.status === 400 ? { kind: 'bad-filter' }
                : { kind: 'error', status: result.status };
            return;
        }

        this._entries = result.data.entries;
        this._next = result.data.next;
        this._load = { kind: 'loaded' };
    }

    // ── Actions ──────────────────────────────────────────────────────────────────────────────────────

    /** Filters by pushing an address, so the filtered view can be reloaded, shared and gone back from. */
    private _filterBy(filter: DeliveryFilter | undefined): void
    {
        const query = filterQuery(filter);
        adminNavigate(`/deliveries${query ? `?${query}` : ''}`);
    }

    private _onSubmit(e: SubmitEvent): void
    {
        e.preventDefault();
        const value = this._formValue.trim();
        if (!value) return;

        const linkId = this._formLinkId.trim();
        this._filterBy(this._formKind === 'link' && linkId
            ? { kind: 'link', value, linkId }
            : { kind: this._formKind, value });
    }

    private _clear(): void
    {
        this._filterBy(undefined);
    }

    private _onKindChange(e: Event): void
    {
        this._formKind = (e.target as HTMLSelectElement).value as FilterKind;
    }

    private _onValueInput(e: InputEvent): void
    {
        this._formValue = (e.target as HTMLInputElement).value;
    }

    private _onLinkIdInput(e: InputEvent): void
    {
        this._formLinkId = (e.target as HTMLInputElement).value;
    }

    private _nextPage(): void
    {
        if (this._next === null) return;
        this._cursors.push(this._next);
        this._pageIndex++;
        this._open = new Set();
        void this._fetch(this._next);
    }

    private _previousPage(): void
    {
        if (this._pageIndex === 0) return;
        this._pageIndex--;
        this._cursors.length = this._pageIndex + 1;
        this._open = new Set();
        void this._fetch(this._cursors[this._pageIndex]);
    }

    private _toggle(id: string): void
    {
        const open = new Set(this._open);
        if (!open.delete(id)) open.add(id);
        this._open = open;
    }

    /** Enter or Space on the row itself opens it; on a button inside it, the button acts instead. */
    private _onRowKey(e: KeyboardEvent, id: string): void
    {
        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        this._toggle(id);
    }

    // ── Rendering ────────────────────────────────────────────────────────────────────────────────────

    override render()
    {
        return html`
            <div class="rl-column rl-gap-l">
                <div class="rl-column rl-gap-s">
                    <h1>Deliveries</h1>
                    <p class="admin-lede">
                        Every webhook delivery attempt, newest first. A failed attempt and its retry are two rows;
                        filter by the event to see them together.
                    </p>
                </div>
                ${this._form()}
                ${this._body()}
            </div>
        `;
    }

    private _form(): TemplateResult
    {
        const kind = FILTER_KINDS.find(k => k.kind === this._formKind) ?? FILTER_KINDS[0];
        const isLink = this._formKind === 'link';

        return html`
            <div class="rl-column rl-gap-s">
                <form class="admin-filter rl-row rl-gap-s" @submit=${this._onSubmit}>
                    <select aria-label="Filter by" .value=${this._formKind} @change=${this._onKindChange}>
                        ${FILTER_KINDS.map(k => html`
                            <option value=${k.kind} ?selected=${k.kind === this._formKind}>${k.label}</option>
                        `)}
                    </select>
                    <input
                        type="text"
                        required
                        aria-label=${isLink ? 'Link type' : kind.label}
                        placeholder=${kind.placeholder}
                        pattern=${isLink ? LINK_TYPE_PATTERN : nothing}
                        title=${isLink ? 'A lowercase type, such as license' : nothing}
                        .value=${this._formValue}
                        @input=${this._onValueInput} />
                    ${when(isLink, () => html`
                        <input
                            type="text"
                            aria-label="Record id"
                            placeholder="Id (optional)"
                            .value=${this._formLinkId}
                            @input=${this._onLinkIdInput} />
                    `)}
                    <button type="submit">Filter</button>
                    ${when(this._filter, () => html`
                        <button type="button" @click=${this._clear}>Clear</button>
                    `)}
                </form>
                ${when(this._filter, filter => html`
                    <p class="admin-filter-note">Showing deliveries for <strong>${describeFilter(filter)}</strong>.</p>
                `)}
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
            case 'log-off':
                return html`
                    <div class="admin-notice rl-column rl-gap-s">
                        <strong>The delivery log is off.</strong>
                        <span>
                            Deliveries are listed once the app names a store for them in <code>AddAdmin</code>,
                            such as <code>.UseDynamoDb("webhook-log")</code> from the PaySignal.DynamoDb package.
                        </span>
                    </div>
                `;
            case 'bad-filter':
                return html`<p role="alert">The filter in the address is not one the log can answer. Clear it and pick one again.</p>`;
            case 'error':
                return html`<p role="alert">Could not load the deliveries${load.status ? ` (${load.status})` : ''}. Try again shortly.</p>`;
            case 'loaded':
                return this._entries.length === 0 && this._pageIndex === 0
                    ? html`<p class="admin-muted">${this._filter ? 'No deliveries match.' : 'No deliveries yet.'}</p>`
                    : this._table();
        }
    }

    private _table(): TemplateResult
    {
        return html`
            <div class="rl-column rl-gap-l">
                <div class="admin-table-wrap">
                    <table class="admin-table">
                        <thead>
                            <tr>
                                <th>Received</th>
                                <th>Outcome</th>
                                <th>Event</th>
                                <th>Signal</th>
                                <th>Handlers</th>
                                <th>Linked</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${repeat(this._entries, entry => entry.id, entry => this._row(entry))}
                        </tbody>
                    </table>
                </div>
                <div class="admin-pagination rl-row rl-gap-s">
                    <button type="button" ?disabled=${this._pageIndex === 0} @click=${this._previousPage}>Previous</button>
                    <button type="button" ?disabled=${this._next === null} @click=${this._nextPage}>Next</button>
                </div>
            </div>
        `;
    }

    private _row(entry: DeliveryEntry): TemplateResult
    {
        const open = this._open.has(entry.id);

        return html`
            <tr class=${classMap({ 'admin-table__row': true, 'admin-table__row--open': open })}
                tabindex="0"
                aria-expanded=${open ? 'true' : 'false'}
                @click=${() => this._toggle(entry.id)}
                @keydown=${(e: KeyboardEvent) => this._onRowKey(e, entry.id)}>
                <td class="rl-text-nowrap" title=${entry.receivedAt}>${formatTime(entry.receivedAt)}</td>
                <td>${this._badge(entry)}</td>
                <td>${this._eventCell(entry)}</td>
                <td>${entry.signal ?? html`<span class="admin-muted">—</span>`}</td>
                <td>${this._handlersCell(entry)}</td>
                <td>${this._linksCell(entry.links)}</td>
            </tr>
            ${when(open, () => html`
                <tr class="admin-deliveries__detail">
                    <td colspan="6">${this._detail(entry)}</td>
                </tr>
            `)}
        `;
    }

    private _badge(entry: DeliveryEntry): TemplateResult
    {
        return html`<span class="admin-badge admin-badge--${outcomeTone(entry.outcome)}">${outcomeLabel(entry.outcome)}</span>`;
    }

    private _eventCell(entry: DeliveryEntry): TemplateResult
    {
        if (entry.outcome === 'unknown-provider')
            return html`<span class="admin-danger">No provider named “${entry.provider}”</span>`;

        if (entry.rejection)
            return html`<span class="admin-danger">${rejectionLabel(entry.rejection)}</span>`;

        return html`
            <div class="rl-column">
                <span>${entry.eventType ?? '—'}</span>
                ${when(entry.eventId, id => html`<span class="admin-mono admin-muted">${id}</span>`)}
            </div>
        `;
    }

    private _handlersCell(entry: DeliveryEntry): TemplateResult
    {
        const summary = handlersSummary(entry.handlers);
        if (!summary) return html`<span class="admin-muted">—</span>`;

        return entry.handlers.some(h => !h.succeeded)
            ? html`<span class="admin-danger">${summary}</span>`
            : html`${summary}`;
    }

    private _linksCell(links: readonly DeliveryLink[]): TemplateResult
    {
        if (links.length === 0) return html`<span class="admin-muted">—</span>`;

        return html`
            <div class="rl-row rl-gap-xs">
                ${links.map(link => html`
                    <button type="button" class="admin-chip" title="Show every delivery for ${link.type} ${link.id}"
                        @click=${(e: Event) => this._filterByLink(e, link)}>
                        ${link.type} <span class="admin-mono">${link.id}</span>
                    </button>
                `)}
            </div>
        `;
    }

    private _filterByLink(e: Event, link: DeliveryLink): void
    {
        e.stopPropagation();
        this._filterBy({ kind: 'link', value: link.type, linkId: link.id });
    }

    private _filterById(e: Event, kind: FilterKind, value: string, provider: string): void
    {
        e.stopPropagation();
        this._filterBy({ kind, value, provider });
    }

    // ── The opened row ───────────────────────────────────────────────────────────────────────────────

    private _detail(entry: DeliveryEntry): TemplateResult
    {
        const refs = entry.refs;

        return html`
            <dl class="admin-detail rl-column rl-gap-s">
                ${this._field('Provider', html`${entry.provider}`)}
                ${when(entry.eventId, id => this._field('Event', html`
                    ${this._idButton('event', id, entry.provider)}
                    ${entry.eventType ? html`<span class="admin-muted"> · ${entry.eventType}</span>` : nothing}
                `))}
                ${when(entry.occurredAt, occurredAt => this._field('Occurred', html`
                    ${formatTime(occurredAt)}
                    <span class="admin-muted"> · arrived after ${lagText(occurredAt, entry.receivedAt)}</span>
                `))}
                ${when(refs?.transactionId, id => this._field('Transaction', this._idButton('transaction', id, entry.provider)))}
                ${when(refs?.subscriptionId, id => this._field('Subscription', this._idButton('subscription', id, entry.provider)))}
                ${when(refs?.customerId, id => this._field('Customer', this._idButton('customer', id, entry.provider)))}
                ${when(refs?.adjustmentId, id => this._field('Adjustment', html`<span class="admin-mono">${id}</span>`))}
                ${when(entry.rejection, rejection => this._field('Rejected', html`<span class="admin-danger">${rejectionLabel(rejection)}</span>`))}
                ${when(entry.detail, detail => this._field('Detail', html`${detail}`))}
                ${when(entry.handlers.length > 0, () => this._field('Handlers', html`
                    <ul class="admin-detail__list rl-column rl-gap-xs">
                        ${entry.handlers.map(h => html`
                            <li>
                                <span class="admin-mono">${h.handler}</span>
                                ${h.succeeded
                                    ? html`<span class="admin-muted"> · ran</span>`
                                    : html`<span class="admin-danger"> · failed${h.error ? html` (<span class="admin-mono">${h.error}</span>)` : nothing}</span>`}
                            </li>
                        `)}
                    </ul>
                `))}
                ${when(entry.links.length > 0, () => this._field('Linked', html`
                    <ul class="admin-detail__list rl-column rl-gap-xs">
                        ${entry.links.map(link => html`
                            <li class="rl-row rl-gap-s">
                                <button type="button" class="admin-chip" @click=${(e: Event) => this._filterByLink(e, link)}>
                                    ${link.type} <span class="admin-mono">${link.id}</span>
                                </button>
                                ${when(link.url, url => html`
                                    <a href=${url} target="_blank" rel="noopener noreferrer" @click=${(e: Event) => e.stopPropagation()}>Open in the app ↗</a>
                                `)}
                            </li>
                        `)}
                    </ul>
                `))}
                ${this._field('Entry', html`<span class="admin-mono admin-muted">${entry.id}</span>`)}
            </dl>
        `;
    }

    private _field(label: string, value: TemplateResult): TemplateResult
    {
        return html`
            <div class="rl-row rl-gap-m">
                <dt class="admin-detail__label">${label}</dt>
                <dd class="rl-width-fill">${value}</dd>
            </div>
        `;
    }

    /** An id from a row filters under that row's provider: the id is that provider's own. */
    private _idButton(kind: FilterKind, id: string, provider: string): TemplateResult
    {
        return html`
            <button type="button" class="admin-idlink admin-mono" title="Show every delivery for this ${kind}"
                @click=${(e: Event) => this._filterById(e, kind, id, provider)}>${id}</button>
        `;
    }
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-deliveries-page': PaySignalDeliveriesPage;
    }
}

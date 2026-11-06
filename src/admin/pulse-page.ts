import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { adminApi } from './admin-api.js';
import { dayDetail, dayLabel, lagSummary, sinceText, type PulseDay, type PulseReport } from './pulse-model.js';

type LoadState =
    | { kind: 'loading' }
    | { kind: 'loaded' }
    | { kind: 'log-off' }
    | { kind: 'error'; status: number };

// The tallest bar a day's total can draw, in pixels; every other bar is scaled against the window's own
// busiest day, so a quiet log's small counts still read as a shape rather than a flat line.
const MAX_BAR_HEIGHT = 84;

/** Counts, not money — Paddle's own dashboard already shows revenue. Deliveries per day over two weeks, by outcome and signal, and how long since the last one arrived. */
@customElement('paysignal-pulse-page')
export class PaySignalPulsePage extends LitElement
{
    @state() private accessor _load: LoadState = { kind: 'loading' };
    @state() private accessor _report: PulseReport | null = null;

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
        const result = await adminApi.getJson<PulseReport>('pulse');

        if (!result.ok)
        {
            this._load = result.status === 404 ? { kind: 'log-off' } : { kind: 'error', status: result.status };
            return;
        }

        this._report = result.data;
        this._load = { kind: 'loaded' };
    }

    override render()
    {
        return html`
            <div class="rl-column rl-gap-l">
                <div class="rl-column rl-gap-s">
                    <h1>Pulse</h1>
                    <p class="admin-lede">
                        Deliveries over the last two weeks: counts only, never money — the provider's own dashboard
                        already shows revenue.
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
            case 'log-off':
                return html`
                    <div class="admin-notice rl-column rl-gap-s">
                        <strong>The delivery log is off.</strong>
                        <span>Pulse reads the log for its counts, so it needs one — see Deliveries.</span>
                    </div>
                `;
            case 'error':
                return html`<p role="alert">Could not load Pulse${load.status ? ` (${load.status})` : ''}. Try again shortly.</p>`;
            case 'loaded':
                return this._loaded(this._report!);
        }
    }

    private _loaded(report: PulseReport): TemplateResult
    {
        return html`
            <div class="rl-column rl-gap-l">
                <dl class="admin-detail rl-column rl-gap-s">
                    <div class="rl-row rl-gap-m">
                        <dt class="admin-detail__label">Last delivery</dt>
                        <dd class="rl-width-fill">${report.lastDeliveryAt ? sinceText(report.lastDeliveryAt) : html`<span class="admin-muted">Never</span>`}</dd>
                    </div>
                    ${report.lag ? html`
                        <div class="rl-row rl-gap-m">
                            <dt class="admin-detail__label">Arrival lag</dt>
                            <dd class="rl-width-fill">
                                ${lagSummary(report.lag)}
                                <span class="admin-muted"> · over ${report.lag.count} ${report.lag.count === 1 ? 'event' : 'events'}, each by its first attempt</span>
                            </dd>
                        </div>
                    ` : nothing}
                </dl>
                ${this._chart(report.days)}
                <p class="admin-muted">Days run midnight to midnight UTC.</p>
                ${report.truncated ? html`
                    <p class="admin-muted">The log held more than this page reads in one pass; the counts above are a lower bound.</p>
                ` : nothing}
            </div>
        `;
    }

    private _chart(days: readonly PulseDay[]): TemplateResult
    {
        const max = Math.max(1, ...days.map(d => d.total));

        return html`
            <div class="admin-pulse-chart rl-nowrap-scroll rl-gap-xs rl-align-end" role="img" aria-label="Deliveries per UTC day">
                ${days.map(day => html`
                    <div class="admin-pulse-col rl-column rl-gap-xs rl-align-center" title=${dayDetail(day)}>
                        <span class="admin-pulse-col__count admin-muted">${day.total || ''}</span>
                        ${this._bar(day.total, max)}
                        <span class="admin-pulse-col__label admin-muted">${dayLabel(day.date)}</span>
                    </div>
                `)}
            </div>
        `;
    }

    /**
     * The bar's height is data, set as SVG geometry (an ordinary attribute), not a "style" attribute:
     * the area's Content-Security-Policy carries no style-src exception, so an inline style is silently
     * dropped rather than drawn.
     */
    private _bar(total: number, max: number): TemplateResult
    {
        const height = Math.round((total / max) * MAX_BAR_HEIGHT) || 2;

        return html`
            <svg class="admin-pulse-bar" width="24" height=${MAX_BAR_HEIGHT} viewBox="0 0 24 ${MAX_BAR_HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
                <rect x="0" y=${MAX_BAR_HEIGHT - height} width="24" height=${height} rx="3"></rect>
            </svg>
        `;
    }
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-pulse-page': PaySignalPulsePage;
    }
}

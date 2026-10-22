import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { adminApi } from './admin-api.js';
import { formatTime } from './deliveries-model.js';
import {
    flagLabel, reconciliationSummary,
    type ReconciliationFlag, type ReconciliationReport, type ReconciliationResponse,
} from './reconciliation-model.js';
import { providerName, statusLabel, statusTone, type SetupFinding } from './setup-model.js';

type LoadState =
    | { kind: 'loading' }
    | { kind: 'loaded' }
    | { kind: 'log-off' }
    | { kind: 'error'; status: number };

/**
 * Paddle's own events against what it says it sent this app's destination, against what actually arrived
 * in the log — live, over the last week.
 */
@customElement('paysignal-reconciliation-page')
export class PaySignalReconciliationPage extends LitElement
{
    @state() private accessor _load: LoadState = { kind: 'loading' };
    @state() private accessor _reports: ReconciliationReport[] = [];
    @state() private accessor _checking = false;

    override createRenderRoot(): HTMLElement
    {
        return this;
    }

    override connectedCallback(): void
    {
        super.connectedCallback();
        void this._check();
    }

    private async _check(): Promise<void>
    {
        this._checking = true;
        const result = await adminApi.getJson<ReconciliationResponse>('reconciliation');
        this._checking = false;

        if (!result.ok)
        {
            this._load = result.status === 404 ? { kind: 'log-off' } : { kind: 'error', status: result.status };
            return;
        }

        this._reports = result.data.providers;
        this._load = { kind: 'loaded' };
    }

    override render()
    {
        return html`
            <div class="rl-column rl-gap-l">
                <div class="rl-column rl-gap-s">
                    <div class="rl-row rl-justify-between rl-align-center">
                        <h1>Reconciliation</h1>
                        <button type="button" class="admin-btn" ?disabled=${this._checking} @click=${this._check}>
                            ${this._checking ? 'Checking…' : 'Check again'}
                        </button>
                    </div>
                    <p class="admin-lede">
                        The provider's own events against what it says it sent this app's destination, against what
                        actually arrived in the log — live, over the last week. Read only; nothing is changed or stored.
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
                return html`<p>Checking…</p>`;
            case 'log-off':
                return html`
                    <div class="admin-notice rl-column rl-gap-s">
                        <strong>The delivery log is off.</strong>
                        <span>Reconciliation compares Paddle's account against the log, so it needs one — see Deliveries.</span>
                    </div>
                `;
            case 'error':
                return html`<p role="alert">Could not run the check${load.status ? ` (${load.status})` : ''}. Try again shortly.</p>`;
            case 'loaded':
                return this._reports.length === 0
                    ? html`<p class="admin-muted">No payment provider registered here can reconcile itself.</p>`
                    : html`${this._reports.map(report => this._report(report))}`;
        }
    }

    private _report(report: ReconciliationReport): TemplateResult
    {
        const summary = reconciliationSummary(report);

        return html`
            <section class="rl-column rl-gap-m" aria-label=${providerName(report.provider)}>
                <div class="rl-row rl-gap-m rl-align-center">
                    <h2>${providerName(report.provider)}</h2>
                    <span class="admin-badge admin-badge--${statusTone(summary.status)}">${summary.text}</span>
                    <span class="admin-muted">${formatTime(report.windowStart)} – ${formatTime(report.windowEnd)}</span>
                </div>
                <div class="admin-card rl-column rl-gap-m">
                    ${this._findings(report.findings)}
                </div>
                ${report.flags.length > 0 ? this._flags(report.flags) : nothing}
            </section>
        `;
    }

    private _findings(findings: readonly SetupFinding[]): TemplateResult
    {
        return html`
            <ul class="admin-findings rl-column rl-gap-m">
                ${findings.map(finding => html`
                    <li class="rl-row rl-gap-m rl-align-start">
                        <span class="admin-finding__status">
                            <span class="admin-badge admin-badge--${statusTone(finding.status)}">${statusLabel(finding.status)}</span>
                        </span>
                        <div class="rl-column rl-gap-xs rl-width-fill">
                            <strong>${finding.title}</strong>
                            <span>${finding.detail}</span>
                        </div>
                    </li>
                `)}
            </ul>
        `;
    }

    private _flags(flags: readonly ReconciliationFlag[]): TemplateResult
    {
        return html`
            <div class="admin-table-wrap">
                <table class="admin-table">
                    <thead>
                        <tr>
                            <th>Kind</th>
                            <th>When</th>
                            <th>Event</th>
                            <th>Detail</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${flags.map(flag => html`
                            <tr>
                                <td><span class="admin-badge admin-badge--danger">${flagLabel(flag.kind)}</span></td>
                                <td class="rl-text-nowrap" title=${flag.at}>${formatTime(flag.at)}</td>
                                <td>
                                    ${flag.eventType ?? html`<span class="admin-muted">—</span>`}
                                    ${flag.eventId ? html`<div class="admin-mono admin-muted">${flag.eventId}</div>` : nothing}
                                </td>
                                <td>${flag.detail}</td>
                            </tr>
                        `)}
                    </tbody>
                </table>
            </div>
        `;
    }
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-reconciliation-page': PaySignalReconciliationPage;
    }
}

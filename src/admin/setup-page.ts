import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { when } from 'lit/directives/when.js';
import { adminApi } from './admin-api.js';
import {
    providerName, reportSummary, statusLabel, statusTone,
    type SetupDestination, type SetupFinding, type SetupReport, type SetupResponse,
} from './setup-model.js';

type LoadState =
    | { kind: 'loading' }
    | { kind: 'loaded' }
    | { kind: 'error'; status: number };

/** Each provider's settings checked live against its account there: read-only, stored nowhere. */
@customElement('paysignal-setup-page')
export class PaySignalSetupPage extends LitElement
{
    @state() private accessor _load: LoadState = { kind: 'loading' };
    @state() private accessor _reports: SetupReport[] = [];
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

    /** Asks the provider afresh. The last answer stays on screen while the next one comes. */
    private async _check(): Promise<void>
    {
        this._checking = true;
        const result = await adminApi.getJson<SetupResponse>('setup');
        this._checking = false;

        if (!result.ok)
        {
            this._load = { kind: 'error', status: result.status };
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
                        <h1>Setup</h1>
                        <button type="button" class="admin-btn" ?disabled=${this._checking} @click=${this._check}>
                            ${this._checking ? 'Checking…' : 'Check again'}
                        </button>
                    </div>
                    <p class="admin-lede">
                        This app's payment settings checked against its account at the provider, live: the webhook
                        destinations there, the events they send, and the secret they sign with. Read only; nothing is
                        changed or stored.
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
            case 'error':
                return html`<p role="alert">Could not run the check${load.status ? ` (${load.status})` : ''}. Try again shortly.</p>`;
            case 'loaded':
                return this._reports.length === 0
                    ? html`<p class="admin-muted">No payment provider registered here can check its own setup.</p>`
                    : html`${this._reports.map(report => this._report(report))}`;
        }
    }

    private _report(report: SetupReport): TemplateResult
    {
        const summary = reportSummary(report);

        return html`
            <section class="rl-column rl-gap-m" aria-label=${providerName(report.provider)}>
                <div class="rl-row rl-gap-m rl-align-center">
                    <h2>${providerName(report.provider)}</h2>
                    <span class="admin-badge admin-badge--${statusTone(summary.status)}">${summary.text}</span>
                </div>
                <div class="admin-card rl-column rl-gap-m">
                    <h3>This app</h3>
                    ${this._findings(report.settings)}
                </div>
                ${report.destinations.map(destination => this._destination(destination))}
            </section>
        `;
    }

    private _destination(destination: SetupDestination): TemplateResult
    {
        return html`
            <div class="admin-card rl-column rl-gap-m">
                <div class="rl-column rl-gap-xs">
                    <div class="rl-row rl-gap-s rl-align-center">
                        <h3>${destination.name}</h3>
                        ${when(destination.usesThisSecret, () => html`<span class="admin-badge admin-badge--ok">This app's destination</span>`)}
                        ${when(destination.atThisHost, () => html`<span class="admin-badge admin-badge--muted">This address</span>`)}
                    </div>
                    <span class="admin-mono admin-muted">${destination.url}</span>
                </div>
                ${this._findings(destination.findings)}
            </div>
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
                            ${finding.items.length > 0
                                ? html`
                                    <ul class="admin-detail__list rl-column rl-gap-xs">
                                        ${finding.items.map(item => html`<li class="admin-mono">${item}</li>`)}
                                    </ul>
                                `
                                : nothing}
                        </div>
                    </li>
                `)}
            </ul>
        `;
    }
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-setup-page': PaySignalSetupPage;
    }
}

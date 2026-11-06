import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { PAYSIGNAL_MARK } from '../components/brand-mark.js';
import { adminApi } from './admin-api.js';
import { adminNavigate, parseRoute, type AdminRoute } from './admin-router.js';
import './deliveries-page.js';
import './pulse-page.js';
import './reconciliation-page.js';
import './setup-page.js';
import './test-events-page.js';
import { initTheme, toggleTheme } from './theme.js';

interface SelfResponse
{
    email: string | null;
    name: string | null;
}

type ViewState =
    | { kind: 'loading' }
    | { kind: 'sign-in-required' }
    | { kind: 'forbidden' }
    | { kind: 'error'; status: number }
    | { kind: 'allowed' };

// Circle-half: a generic light/dark glyph, drawn in currentColor.
const THEME_ICON = html`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" viewBox="0 0 256 256" aria-hidden="true" focusable="false"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm8,16.37a86.4,86.4,0,0,1,16,3V212.67a86.4,86.4,0,0,1-16,3Zm32,9.26a87.81,87.81,0,0,1,16,10.54V195.83a87.81,87.81,0,0,1-16,10.54ZM40,128a88.11,88.11,0,0,1,80-87.63V215.63A88.11,88.11,0,0,1,40,128Zm160,50.54V77.46a87.82,87.82,0,0,1,0,101.08Z"></path></svg>`;

// Bars: counts over time.
const PULSE_ICON = html`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <rect x="4" y="12" width="4" height="8" rx="1"/>
    <rect x="10" y="5" width="4" height="15" rx="1"/>
    <rect x="16" y="9" width="4" height="11" rx="1"/>
</svg>`;

// A tray with an arrow into it: deliveries arriving.
const DELIVERIES_ICON = html`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <path d="M3 13h5l1.5 3h5l1.5-3h5v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
    <path d="M12 3v7"/>
    <path d="m8.5 6.5 3.5 3.5 3.5-3.5"/>
</svg>`;

// Two overlapping circles: matching one account of events against another.
const RECONCILIATION_ICON = html`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <circle cx="9.5" cy="12" r="6.5"/>
    <circle cx="14.5" cy="12" r="6.5"/>
</svg>`;

// A check in a circle: the setup, checked.
const SETUP_ICON = html`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="8.5"/>
    <path d="m8.5 12.2 2.4 2.4 4.6-4.8"/>
</svg>`;

// A paper plane: one event, sent.
const TEST_EVENT_ICON = html`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <line x1="21" y1="3" x2="11" y2="13"/>
    <polygon points="21 3 14.5 21 11 13 3 9.5 21 3"/>
</svg>`;

@customElement('paysignal-admin-app')
export class PaySignalAdminApp extends LitElement
{
    /** The package version, filled in by the server; shown at the foot of the sidebar. */
    @property() accessor version = '';

    @state() private accessor _view: ViewState = { kind: 'loading' };
    @state() private accessor _self: SelfResponse | null = null;
    @state() private accessor _route: AdminRoute = { page: 'pulse' };

    private _onPopState = (): void => { this._route = parseRoute(); };

    override createRenderRoot(): HTMLElement
    {
        return this;
    }

    override connectedCallback(): void
    {
        super.connectedCallback();
        initTheme();
        // Read once, straight from the markup the server wrote: they never change after load.
        adminApi.init(this.getAttribute('token-url') ?? '', this.getAttribute('token-field') ?? '', this.getAttribute('app-root') ?? '');
        this._route = parseRoute();
        window.addEventListener('popstate', this._onPopState);
        void this._boot();
    }

    override disconnectedCallback(): void
    {
        super.disconnectedCallback();
        window.removeEventListener('popstate', this._onPopState);
    }

    private async _boot(): Promise<void>
    {
        if (!await adminApi.refresh())
        {
            this._view = { kind: 'sign-in-required' };
            return;
        }

        const result = await adminApi.getJson<SelfResponse>('self');
        if (result.ok)
        {
            this._self = result.data;
            this._view = { kind: 'allowed' };
            return;
        }

        this._view = result.status === 401 ? { kind: 'sign-in-required' }
            : result.status === 403 ? { kind: 'forbidden' }
            : { kind: 'error', status: result.status };
    }

    override render()
    {
        return html`
            ${this._header()}
            ${this._body()}
        `;
    }

    private _body(): TemplateResult
    {
        const view = this._view;
        switch (view.kind)
        {
            case 'loading':
                return html`<main class="admin-main"><p>Loading…</p></main>`;
            case 'sign-in-required':
                return html`
                    <main class="admin-main">
                        <p>Sign in to the app first, then reopen this page.</p>
                        <a href=${adminApi.appRoot}>Go to the app</a>
                    </main>
                `;
            case 'forbidden':
                return html`
                    <main class="admin-main">
                        <p>You're signed in, but this account doesn't have access to the admin area.</p>
                    </main>
                `;
            case 'error':
                return html`
                    <main class="admin-main">
                        <p>The admin area could not be reached${view.status ? ` (${view.status})` : ''}. Try reloading the page.</p>
                    </main>
                `;
            case 'allowed':
                return html`
                    <div class="admin-shell rl-row rl-nowrap rl-align-stretch">
                        ${this._sidebar()}
                        <main class="admin-main rl-width-fill rl-scroll">
                            ${this._page()}
                        </main>
                    </div>
                `;
        }
    }

    private _header(): TemplateResult
    {
        return html`
            <header class="admin-topbar rl-row rl-justify-between rl-align-center">
                <div class="rl-row rl-gap-m rl-align-center">
                    ${PAYSIGNAL_MARK}
                    <span class="admin-topbar__name">PaySignal</span>
                    <span class="admin-topbar__label">ADMIN</span>
                </div>
                <div class="rl-row rl-gap-m rl-align-center">
                    ${this._self ? html`<span class="admin-topbar__user">${this._self.name || this._self.email}</span>` : nothing}
                    <button class="admin-theme-btn" @click=${toggleTheme} aria-label="Toggle theme">
                        ${THEME_ICON}
                    </button>
                </div>
            </header>
        `;
    }

    private _sidebar(): TemplateResult
    {
        const page = this._route.page;

        // The version sits beside the nav, not in it: it is not one of the links.
        return html`
            <div class="admin-sidebar rl-column rl-gap-xs">
                <nav aria-label="Admin sections" class="rl-column rl-gap-xs">
                    ${this._link('/', 'Pulse', PULSE_ICON, page === 'pulse')}
                    ${this._link('/deliveries', 'Deliveries', DELIVERIES_ICON, page === 'deliveries')}
                    ${this._link('/reconciliation', 'Reconciliation', RECONCILIATION_ICON, page === 'reconciliation')}
                    ${this._link('/setup', 'Setup', SETUP_ICON, page === 'setup')}
                    ${this._link('/test-events', 'Send test event', TEST_EVENT_ICON, page === 'test-events')}
                </nav>
                <span class="admin-sidebar-version" title="PaySignal version">(${this.version})</span>
            </div>
        `;
    }

    private _link(path: string, label: string, icon: TemplateResult, active: boolean): TemplateResult
    {
        return html`
            <a href="${adminApi.root}${path}"
               class=${classMap({ 'admin-nav-link': true, 'admin-nav-link--active': active })}
               aria-current=${active ? 'page' : nothing}
               @click=${(e: MouseEvent) => this._onNavClick(e, path)}>
                <span class="admin-nav-link__icon">${icon}</span>
                <span>${label}</span>
            </a>
        `;
    }

    /** Moves within the page on a plain click, and leaves a modified one (new tab, new window) to the
     *  browser: the links are real addresses, so both work. */
    private _onNavClick(e: MouseEvent, path: string): void
    {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        adminNavigate(path);
    }

    private _page(): TemplateResult
    {
        switch (this._route.page)
        {
            case 'deliveries':
                return html`<paysignal-deliveries-page></paysignal-deliveries-page>`;
            case 'reconciliation':
                return html`<paysignal-reconciliation-page></paysignal-reconciliation-page>`;
            case 'setup':
                return html`<paysignal-setup-page></paysignal-setup-page>`;
            case 'test-events':
                return html`<paysignal-test-events-page></paysignal-test-events-page>`;
            case 'pulse':
                return html`<paysignal-pulse-page></paysignal-pulse-page>`;
        }
    }
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-admin-app': PaySignalAdminApp;
    }
}

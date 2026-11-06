import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { PAYSIGNAL_MARK } from './brand-mark.js';

// A self-contained, self-styled button, unlike <paysignal-checkout> and <paysignal-manage>: this is
// a secondary launcher an app drops into its own admin chrome (a sidebar, a settings page), not the
// app's primary UI, so it should not need the host to write CSS for it to look right. Colour comes
// from currentColor and color-mix against it, so it reads correctly on whatever the host's text colour
// is, light or dark, with no theme to set or detect. The mark keeps its fixed gold. Styled to sit
// beside AuthStack's <authstack-admin-open> as one group.
const styles = css`
    :host {
        display: block;
    }

    .btn {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        width: 100%;
        box-sizing: border-box;
        padding: 0.5rem 0.625rem;
        border-radius: 6px;
        border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
        background: color-mix(in srgb, currentColor 6%, transparent);
        color: inherit;
        font: inherit;
        font-size: 0.8125rem;
        font-weight: 500;
        line-height: 1.2;
        text-decoration: none;
        cursor: pointer;
    }

    .btn:hover {
        background: color-mix(in srgb, currentColor 12%, transparent);
    }

    .btn:focus-visible {
        outline: 2px solid #9e8b00;
        outline-offset: 2px;
    }

    .icon {
        flex: none;
        display: flex;
        width: 1rem;
        height: 1rem;
    }

    .icon svg {
        width: 100%;
        height: 100%;
    }

    .label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
`;

/**
 * Opens PaySignal's admin area in a new tab. The area is where the app's `MapPaySignal(prefix)` put it,
 * `/{prefix}/admin`: `/paysignal/admin` with the default prefix, which is this element's default too. It
 * sits on the app's own pages, which PaySignal doesn't render, so it can't know the app's path base: an app
 * under `UsePathBase("/myapp")` sets `href` to `/myapp/paysignal/admin`.
 */
@customElement('paysignal-admin-open')
export class PaySignalAdminOpen extends LitElement
{
    static override styles = styles;

    /** The admin area's address; set it when the app mapped PaySignal under another prefix or runs under a path base. */
    @property() accessor href = '/paysignal/admin';

    /** The button's text. */
    @property() accessor label = 'PaySignal Admin';

    override render()
    {
        return html`
            <a class="btn" href=${this.href} target="_blank" rel="noopener noreferrer">
                <span class="icon">${PAYSIGNAL_MARK}</span>
                <span class="label">${this.label}</span>
            </a>
        `;
    }
}

declare global
{
    interface HTMLElementTagNameMap
    {
        'paysignal-admin-open': PaySignalAdminOpen;
    }
}

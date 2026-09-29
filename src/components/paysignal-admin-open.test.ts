import { expect, fixture, html } from '@open-wc/testing';
import './paysignal-admin-open.js';
import type { PaySignalAdminOpen } from './paysignal-admin-open.js';

function linkOf(element: PaySignalAdminOpen): HTMLAnchorElement
{
    const link = element.shadowRoot?.querySelector('a');
    if (!link) throw new Error('The launcher rendered no link.');
    return link;
}

describe('paysignal-admin-open', () =>
{
    it('opens the admin area at the default prefix in a new tab', async () =>
    {
        const element = await fixture<PaySignalAdminOpen>(html`<paysignal-admin-open></paysignal-admin-open>`);

        const link = linkOf(element);
        expect(link.getAttribute('href')).to.equal('/paysignal/admin');
        expect(link.target).to.equal('_blank');
        expect(link.rel).to.include('noopener');
    });

    it('follows the app when it mapped PaySignal under another prefix', async () =>
    {
        const element = await fixture<PaySignalAdminOpen>(html`<paysignal-admin-open href="/payments/admin"></paysignal-admin-open>`);

        expect(linkOf(element).getAttribute('href')).to.equal('/payments/admin');
    });

    it('says PaySignal Admin unless given another label', async () =>
    {
        const plain = await fixture<PaySignalAdminOpen>(html`<paysignal-admin-open></paysignal-admin-open>`);
        const labelled = await fixture<PaySignalAdminOpen>(html`<paysignal-admin-open label="Payments"></paysignal-admin-open>`);

        expect(linkOf(plain).textContent?.trim()).to.equal('PaySignal Admin');
        expect(linkOf(labelled).textContent?.trim()).to.equal('Payments');
    });

    it('carries the mark in its own gold', async () =>
    {
        const element = await fixture<PaySignalAdminOpen>(html`<paysignal-admin-open></paysignal-admin-open>`);

        expect(linkOf(element).querySelector('svg path')?.getAttribute('fill')).to.equal('#9e8b00');
    });
});

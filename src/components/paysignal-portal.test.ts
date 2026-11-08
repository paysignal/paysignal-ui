import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import './paysignal-portal.js';
import type { PaySignalPortal } from './paysignal-portal.js';

/** The tab the component opens, as far as it matters: where it is pointed, and whether it was closed. */
interface FakeTab
{
    opener: unknown;
    closed: boolean;
    navigatedTo: string[];
    location: { replace(url: string): void };
    close(): void;
}

const realOpen = window.open;

function stubOpen(tab: FakeTab | null): { calls: unknown[][] }
{
    const calls: unknown[][] = [];
    window.open = ((...args: unknown[]) =>
    {
        calls.push(args);
        return tab;
    }) as typeof window.open;
    return { calls };
}

function makeTab(): FakeTab
{
    const tab: FakeTab = {
        // Not the real window: a failed assertion would try to print it, and that hangs the browser.
        opener: { name: 'the opening page' },
        closed: false,
        navigatedTo: [],
        location: { replace: (url) => { tab.navigatedTo.push(url); } },
        close: () => { tab.closed = true; },
    };
    return tab;
}

function jsonFetcher(body: unknown, status = 200): typeof fetch
{
    return (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
}

function alertText(el: HTMLElement): string | undefined
{
    return el.querySelector('[role="alert"]')?.textContent?.trim();
}

/** Stands in for AbortSignal.timeout, so the request's time limit can pass at once. */
function controlTime(): { elapse(): void; restore(): void }
{
    const real = AbortSignal.timeout;
    const deadlines: AbortController[] = [];
    AbortSignal.timeout = () =>
    {
        const deadline = new AbortController();
        deadlines.push(deadline);
        return deadline.signal;
    };
    return {
        elapse: () => deadlines.forEach((deadline) => deadline.abort(new DOMException('signal timed out', 'TimeoutError'))),
        restore: () => { AbortSignal.timeout = real; },
    };
}

describe('<paysignal-portal>', () =>
{
    afterEach(() =>
    {
        window.open = realOpen;
    });

    it('renders a button that says Manage billing by default', async () =>
    {
        const el = await fixture<PaySignalPortal>(html`<paysignal-portal endpoint="/api/portal"></paysignal-portal>`);

        expect(el.querySelector('button')?.textContent?.trim()).to.equal('Manage billing');
    });

    it('takes the button text from the label attribute', async () =>
    {
        const el = await fixture<PaySignalPortal>(html`<paysignal-portal endpoint="/x" label="Billing"></paysignal-portal>`);

        expect(el.querySelector('button')?.textContent?.trim()).to.equal('Billing');
    });

    it('opens a tab at once, then points it at the portal the app returns', async () =>
    {
        const tab = makeTab();
        const { calls } = stubOpen(tab);
        const el = await fixture<PaySignalPortal>(html`<paysignal-portal endpoint="/api/portal"></paysignal-portal>`);
        let posted: unknown;
        el.body = { account: 'acct-1' };
        el.fetcher = (async (_url: string, init: RequestInit) =>
        {
            posted = JSON.parse(init.body as string);
            return new Response(JSON.stringify({ portalUrl: 'https://paddle.example/portal/1' }));
        }) as unknown as typeof fetch;

        el.querySelector('button')!.click();
        // Opened in the click handler itself, before the request has been answered.
        expect(calls).to.deep.equal([['', '_blank']]);
        await waitUntil(() => tab.navigatedTo.length, 'the tab was never pointed at the portal');

        expect(posted).to.deep.equal({ account: 'acct-1' });
        expect(tab.navigatedTo).to.deep.equal(['https://paddle.example/portal/1']);
        expect(tab.opener).to.equal(null);
        expect(tab.closed).to.equal(false);
    });

    it('sends an empty object when there is no body', async () =>
    {
        stubOpen(makeTab());
        const el = await fixture<PaySignalPortal>(html`<paysignal-portal endpoint="/x"></paysignal-portal>`);
        let posted: unknown;
        el.fetcher = (async (_url: string, init: RequestInit) =>
        {
            posted = JSON.parse(init.body as string);
            return new Response(JSON.stringify({ portalUrl: 'https://paddle.example/p' }));
        }) as unknown as typeof fetch;

        el.querySelector('button')!.click();
        await waitUntil(() => posted, 'the request was never made');

        expect(posted).to.deep.equal({});
    });

    it('says so, and makes no request, when the browser blocks the tab', async () =>
    {
        stubOpen(null);
        const el = await fixture<PaySignalPortal>(html`<paysignal-portal endpoint="/x"></paysignal-portal>`);
        let requested = false;
        el.fetcher = (async () =>
        {
            requested = true;
            return new Response('{}');
        }) as unknown as typeof fetch;
        const errors: CustomEvent[] = [];
        el.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));

        el.querySelector('button')!.click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(alertText(el)).to.contain('blocked');
        expect(requested).to.equal(false);
        expect(errors).to.have.length(1);
        expect(el.querySelector('button')!.disabled).to.equal(false);
    });

    it('closes the tab and says so when the app refuses', async () =>
    {
        const tab = makeTab();
        stubOpen(tab);
        const el = await fixture<PaySignalPortal>(html`<paysignal-portal endpoint="/x"></paysignal-portal>`);
        el.fetcher = jsonFetcher({ title: 'Forbidden' }, 403);
        const errors: CustomEvent[] = [];
        el.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));

        el.querySelector('button')!.click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(alertText(el)).to.equal('Could not open billing. Try again.');
        expect(tab.closed).to.equal(true);
        expect(tab.navigatedTo).to.have.length(0);
        expect(errors[0].detail.error.status).to.equal(403);
        expect(el.querySelector('button')!.disabled).to.equal(false);
    });

    it('closes the tab and says so when the app never answers', async () =>
    {
        const time = controlTime();
        try
        {
            const tab = makeTab();
            stubOpen(tab);
            const el = await fixture<PaySignalPortal>(html`<paysignal-portal endpoint="/x"></paysignal-portal>`);
            el.fetcher = (() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;
            const errors: CustomEvent[] = [];
            el.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));

            el.querySelector('button')!.click();
            time.elapse();
            await waitUntil(() => alertText(el), 'no alert was shown');

            expect(alertText(el)).to.equal('Could not open billing. Try again.');
            expect(tab.closed).to.equal(true);
            expect(errors[0].detail.error.message).to.equal('/x did not answer within 20 seconds.');
            expect(el.querySelector('button')!.disabled).to.equal(false);
        }
        finally
        {
            time.restore();
        }
    });

    it('closes the tab rather than open a portal that is not https', async () =>
    {
        const tab = makeTab();
        stubOpen(tab);
        const el = await fixture<PaySignalPortal>(html`<paysignal-portal endpoint="/x"></paysignal-portal>`);
        el.fetcher = jsonFetcher({ portalUrl: 'javascript:alert(1)' });

        el.querySelector('button')!.click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(tab.closed).to.equal(true);
        expect(tab.navigatedTo).to.have.length(0);
    });

    it('raises an error event when the endpoint attribute is missing', async () =>
    {
        const { calls } = stubOpen(makeTab());
        const el = await fixture<PaySignalPortal>(html`<paysignal-portal></paysignal-portal>`);
        const errors: CustomEvent[] = [];
        el.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));

        el.querySelector('button')!.click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(errors).to.have.length(1);
        expect(calls).to.have.length(0);
    });
});

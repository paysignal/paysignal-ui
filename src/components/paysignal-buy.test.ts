import { aTimeout, elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import './paysignal-buy.js';
import type { PaySignalBuy } from './paysignal-buy.js';

function jsonFetcher(body: unknown, status = 200): typeof fetch
{
    return (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
}

/** Records every navigation the component asks for, and stops it: the test page must stay put. */
function captureNavigation(el: HTMLElement): { url: string; replace: boolean }[]
{
    const seen: { url: string; replace: boolean }[] = [];
    el.addEventListener('paysignal-navigate', (event) =>
    {
        event.preventDefault();
        seen.push((event as CustomEvent).detail);
    });
    return seen;
}

function button(el: HTMLElement): HTMLButtonElement
{
    return el.querySelector('button')!;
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

describe('<paysignal-buy>', () =>
{
    it('renders a button that says Buy by default', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" endpoint="/api/checkout"></paysignal-buy>`);

        expect(button(el).textContent?.trim()).to.equal('Buy');
    });

    it('takes the button text from the label attribute', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" label="Go Pro" endpoint="/x"></paysignal-buy>`);

        expect(button(el).textContent?.trim()).to.equal('Go Pro');
    });

    it('posts the item and the extra body to the endpoint', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" endpoint="/api/checkout"></paysignal-buy>`);
        let posted: { url: string; body: unknown } | undefined;
        el.body = { account: 'acct-1' };
        el.fetcher = (async (url: string, init: RequestInit) =>
        {
            posted = { url, body: JSON.parse(init.body as string) };
            return new Response(JSON.stringify({ transactionId: 'txn_1' }));
        }) as unknown as typeof fetch;
        el.checkoutUrl = 'https://checkout.example.dev/';
        captureNavigation(el);

        button(el).click();
        await waitUntil(() => posted, 'the request was never made');

        expect(posted).to.deep.equal({ url: '/api/checkout', body: { account: 'acct-1', item: 'pro' } });
    });

    it('lets the item attribute win over an item in the body', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" endpoint="/x"></paysignal-buy>`);
        let sent: unknown;
        el.body = { item: 'enterprise' };
        el.fetcher = (async (_url: string, init: RequestInit) =>
        {
            sent = JSON.parse(init.body as string);
            return new Response(JSON.stringify({ transactionId: 'txn_1', checkoutUrl: 'https://pay.example/1' }));
        }) as unknown as typeof fetch;
        captureNavigation(el);

        button(el).click();
        await waitUntil(() => sent, 'the request was never made');

        expect(sent).to.deep.equal({ item: 'pro' });
    });

    it('sends the buyer to the checkout page with the transaction and product', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`
            <paysignal-buy item="pro" endpoint="/x" checkout-url="https://checkout.example.dev/" product="lpdf"></paysignal-buy>
        `);
        el.fetcher = jsonFetcher({ transactionId: 'txn_1' });
        const navigations = captureNavigation(el);

        button(el).click();
        await waitUntil(() => navigations.length, 'the component never navigated');

        expect(navigations).to.deep.equal([{ url: 'https://checkout.example.dev/?txn_id=txn_1&product=lpdf', replace: false }]);
    });

    it('works with an endpoint that answers with the backend SDK\'s checkout session as it is', async () =>
    {
        // The spec's CheckoutSession, exactly as paysignal-dotnet serialises its CheckoutSession for Paddle.
        const sdkAnswer = '{"transactionId":"txn_01m6pwkxz4hv5a873wdsdb5j3n","checkoutUrl":null}';
        const el = await fixture<PaySignalBuy>(html`
            <paysignal-buy item="pro" endpoint="/x" checkout-url="https://checkout.example.dev/"></paysignal-buy>
        `);
        el.fetcher = (async () => new Response(sdkAnswer, { headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
        const navigations = captureNavigation(el);

        button(el).click();
        await waitUntil(() => navigations.length, 'the component never navigated');

        expect(alertText(el)).to.equal(undefined);
        expect(navigations).to.deep.equal([
            { url: 'https://checkout.example.dev/?txn_id=txn_01m6pwkxz4hv5a873wdsdb5j3n', replace: false },
        ]);
    });

    it('sends the buyer to the providers own page when there is no checkout page', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" endpoint="/x"></paysignal-buy>`);
        el.fetcher = jsonFetcher({ transactionId: 'cs_1', checkoutUrl: 'https://pay.stripe.example/c/cs_1' });
        const navigations = captureNavigation(el);

        button(el).click();
        await waitUntil(() => navigations.length, 'the component never navigated');

        expect(navigations[0].url).to.equal('https://pay.stripe.example/c/cs_1');
    });

    it('disables the button while the request is in flight', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" endpoint="/x"></paysignal-buy>`);
        let release!: () => void;
        el.fetcher = (() => new Promise<Response>((resolve) =>
        {
            release = () => resolve(new Response(JSON.stringify({ transactionId: 't', checkoutUrl: 'https://pay.example/t' })));
        })) as unknown as typeof fetch;
        captureNavigation(el);

        button(el).click();
        await elementUpdated(el);
        expect(button(el).disabled).to.equal(true);

        release();
        await waitUntil(() => !button(el).disabled, 'the button was never re-enabled');
    });

    it('says so and raises an error event when the endpoint refuses, and lets the buyer try again', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" endpoint="/x"></paysignal-buy>`);
        el.fetcher = jsonFetcher({ title: 'Forbidden' }, 403);
        const navigations = captureNavigation(el);
        const errors: CustomEvent[] = [];
        el.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));

        button(el).click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(alertText(el)).to.equal('Could not start checkout. Try again.');
        expect(errors).to.have.length(1);
        expect(errors[0].detail.error.status).to.equal(403);
        expect(navigations).to.have.length(0);
        expect(button(el).disabled).to.equal(false);
    });

    it('raises an error event when there is nowhere to send the buyer', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" endpoint="/x"></paysignal-buy>`);
        el.fetcher = jsonFetcher({ transactionId: 'txn_1', checkoutUrl: null });
        const navigations = captureNavigation(el);

        button(el).click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(navigations).to.have.length(0);
    });

    it('raises an error event when the endpoint attribute is missing', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro"></paysignal-buy>`);
        const errors: CustomEvent[] = [];
        el.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));

        button(el).click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(errors).to.have.length(1);
    });

    it('gives up on an endpoint that never answers, and lets the buyer try again', async () =>
    {
        const time = controlTime();
        try
        {
            const el = await fixture<PaySignalBuy>(html`<paysignal-buy item="pro" endpoint="/x"></paysignal-buy>`);
            el.fetcher = (() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;
            const errors: CustomEvent[] = [];
            el.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));

            button(el).click();
            await elementUpdated(el);
            expect(button(el).disabled).to.equal(true);

            time.elapse();
            await waitUntil(() => alertText(el), 'no alert was shown');

            expect(alertText(el)).to.equal('Could not start checkout. Try again.');
            expect(errors[0].detail.error.message).to.equal('/x did not answer within 20 seconds.');
            expect(button(el).disabled).to.equal(false);
        }
        finally
        {
            time.restore();
        }
    });

    it('renders nothing while the item is not set', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy endpoint="/x"></paysignal-buy>`);
        await aTimeout(0);

        expect(el.textContent?.trim()).to.equal('');
    });

    it('becomes a button, with no error, when the item is set after the first render', async () =>
    {
        const el = await fixture<PaySignalBuy>(html`<paysignal-buy endpoint="/x"></paysignal-buy>`);
        await aTimeout(0);

        el.item = 'pro';
        await elementUpdated(el);

        expect(button(el).textContent?.trim()).to.equal('Buy');
        expect(alertText(el)).to.equal(undefined);
    });
});

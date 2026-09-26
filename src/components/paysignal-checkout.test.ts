import { aTimeout, elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import './paysignal-checkout.js';
import type { PaySignalCheckout } from './paysignal-checkout.js';
import type { PaddleGlobal } from '../paddle.js';

// These run in a real browser, where window.location is not configurable, so the URL is changed
// with history.replaceState and the existing query is kept: the test runner identifies its session
// by a parameter already on it.

const ORIGINAL_URL = window.location.href;

function setQuery(entries: Record<string, string>): void
{
    const url = new URL(ORIGINAL_URL);
    for (const [key, value] of Object.entries(entries)) url.searchParams.set(key, value);
    history.replaceState(null, '', url.toString());
}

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

// ── button mode ───────────────────────────────────────────────────────────────

describe('<paysignal-checkout> in button mode', () =>
{
    it('renders a button that says Buy by default', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/api/checkout"></paysignal-checkout>`);

        expect(button(el).textContent?.trim()).to.equal('Buy');
    });

    it('takes the button text from the label attribute', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" label="Go Pro" endpoint="/x"></paysignal-checkout>`);

        expect(button(el).textContent?.trim()).to.equal('Go Pro');
    });

    it('posts the plan and the extra body to the endpoint', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/api/checkout"></paysignal-checkout>`);
        let posted: { url: string; body: unknown } | undefined;
        el.body = { account: 'acct-1' };
        el.fetcher = (async (url: string, init: RequestInit) =>
        {
            posted = { url, body: JSON.parse(init.body as string) };
            return new Response(JSON.stringify({ txn_id: 'txn_1' }));
        }) as unknown as typeof fetch;
        el.checkoutUrl = 'https://checkout.example.dev/';
        captureNavigation(el);

        button(el).click();
        await waitUntil(() => posted, 'the request was never made');

        expect(posted).to.deep.equal({ url: '/api/checkout', body: { account: 'acct-1', plan: 'pro' } });
    });

    it('lets the plan attribute win over a plan in the body', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/x"></paysignal-checkout>`);
        let sent: unknown;
        el.body = { plan: 'enterprise' };
        el.fetcher = (async (_url: string, init: RequestInit) =>
        {
            sent = JSON.parse(init.body as string);
            return new Response(JSON.stringify({ txn_id: 'txn_1', checkout_url: 'https://pay.example/1' }));
        }) as unknown as typeof fetch;
        captureNavigation(el);

        button(el).click();
        await waitUntil(() => sent, 'the request was never made');

        expect(sent).to.deep.equal({ plan: 'pro' });
    });

    it('sends the buyer to the checkout page with the transaction and product', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`
            <paysignal-checkout plan="pro" endpoint="/x" checkout-url="https://checkout.example.dev/" product="lpdf"></paysignal-checkout>
        `);
        el.fetcher = jsonFetcher({ txn_id: 'txn_1' });
        const navigations = captureNavigation(el);

        button(el).click();
        await waitUntil(() => navigations.length, 'the component never navigated');

        expect(navigations).to.deep.equal([{ url: 'https://checkout.example.dev/?txn_id=txn_1&product=lpdf', replace: false }]);
    });

    it('sends the buyer to the providers own page when there is no checkout page', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/x"></paysignal-checkout>`);
        el.fetcher = jsonFetcher({ txn_id: 'cs_1', checkout_url: 'https://pay.stripe.example/c/cs_1' });
        const navigations = captureNavigation(el);

        button(el).click();
        await waitUntil(() => navigations.length, 'the component never navigated');

        expect(navigations[0].url).to.equal('https://pay.stripe.example/c/cs_1');
    });

    it('disables the button while the request is in flight', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/x"></paysignal-checkout>`);
        let release!: () => void;
        el.fetcher = (() => new Promise<Response>((resolve) =>
        {
            release = () => resolve(new Response(JSON.stringify({ txn_id: 't', checkout_url: 'https://pay.example/t' })));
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
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/x"></paysignal-checkout>`);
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
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/x"></paysignal-checkout>`);
        el.fetcher = jsonFetcher({ txn_id: 'txn_1', checkout_url: null });
        const navigations = captureNavigation(el);

        button(el).click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(navigations).to.have.length(0);
    });

    it('raises an error event when the endpoint attribute is missing', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro"></paysignal-checkout>`);
        const errors: CustomEvent[] = [];
        el.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));

        button(el).click();
        await waitUntil(() => alertText(el), 'no alert was shown');

        expect(errors).to.have.length(1);
    });
});

// ── page mode ─────────────────────────────────────────────────────────────────

interface FakePaddle
{
    paddle: PaddleGlobal;
    environment: string[];
    initialised: { token: string }[];
    opened: { transactionId: string; settings?: { successUrl: string } }[];
    emit(event: { name?: string }): void;
}

function installFakePaddle(): FakePaddle
{
    let onEvent: (event: { name?: string }) => void = () => undefined;
    const fake: FakePaddle = {
        environment: [],
        initialised: [],
        opened: [],
        emit: (event) => onEvent(event),
        paddle: {
            Environment: { set: (name) => { fake.environment.push(name); } },
            Initialize: (options) =>
            {
                fake.initialised.push({ token: options.token });
                onEvent = options.eventCallback;
            },
            Checkout: { open: (options) => { fake.opened.push(options); } },
        },
    };
    window.Paddle = fake.paddle;
    return fake;
}

describe('<paysignal-checkout> in page mode', () =>
{
    afterEach(() =>
    {
        delete window.Paddle;
        history.replaceState(null, '', ORIGINAL_URL);
    });

    it('says the link is invalid when it carries no transaction', async () =>
    {
        installFakePaddle();

        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="tok"></paysignal-checkout>`);
        await waitUntil(() => el.textContent?.includes('Invalid checkout link.'), 'the page never said the link was invalid');
    });

    it('says the link is invalid when the page has no client token', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });

        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout></paysignal-checkout>`);
        await waitUntil(() => el.textContent?.includes('Invalid checkout link.'), 'the page never said the link was invalid');

        expect(paddle.opened).to.have.length(0);
    });

    it('opens the overlay for the transaction in the url', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });

        await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="live_tok"></paysignal-checkout>`);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        expect(paddle.initialised).to.deep.equal([{ token: 'live_tok' }]);
        expect(paddle.opened[0].transactionId).to.equal('txn_1');
    });

    it('also reads the providers own _ptxn', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ _ptxn: 'txn_9' });

        await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="tok"></paysignal-checkout>`);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        expect(paddle.opened[0].transactionId).to.equal('txn_9');
    });

    for (const [attribute, sandbox] of [['sandbox="true"', true], ['sandbox', true], ['sandbox="false"', false], ['', false]] as const)
    {
        it(`${sandbox ? 'uses' : 'does not use'} the sandbox for ${attribute ? attribute : 'no sandbox attribute'}`, async () =>
        {
            const paddle = installFakePaddle();
            setQuery({ txn_id: 'txn_1' });
            const container = await fixture<HTMLDivElement>(html`<div></div>`);
            container.innerHTML = `<paysignal-checkout client-token="tok" ${attribute}></paysignal-checkout>`;

            await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

            expect(paddle.environment).to.deep.equal(sandbox ? ['sandbox'] : []);
        });
    }

    it('returns the buyer to the return url, product filled in, when the payment completes', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1', product: 'lpdf' });
        const el = await fixture<PaySignalCheckout>(html`
            <paysignal-checkout client-token="tok" return-url="https://my.example.dev/{product}/activate"></paysignal-checkout>
        `);
        const navigations = captureNavigation(el);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.completed' });

        expect(paddle.opened[0].settings?.successUrl).to.equal('https://my.example.dev/lpdf/activate?_ptxn=txn_1');
        expect(navigations).to.deep.equal([{ url: 'https://my.example.dev/lpdf/activate?_ptxn=txn_1', replace: true }]);
    });

    it('does not trust a product that is not a slug', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1', product: '../evil' });
        const el = await fixture<PaySignalCheckout>(html`
            <paysignal-checkout client-token="tok" return-url="https://my.example.dev/{product}/activate"></paysignal-checkout>
        `);
        const navigations = captureNavigation(el);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.completed' });
        await elementUpdated(el);

        expect(navigations).to.have.length(0);
        expect(paddle.opened[0].settings).to.equal(undefined);
        expect(el.textContent).to.contain('Payment complete.');
    });

    it('says the payment is complete, in the pages own words, when there is nowhere to send the buyer', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });
        const el = await fixture<PaySignalCheckout>(html`
            <paysignal-checkout client-token="tok" complete-message="Thanks! Open the portal."></paysignal-checkout>
        `);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.completed' });
        await elementUpdated(el);

        expect(el.textContent).to.contain('Thanks! Open the portal.');
    });

    it('raises a dismissed event when the buyer closes the overlay without paying', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="tok"></paysignal-checkout>`);
        let dismissed = 0;
        el.addEventListener('paysignal-dismissed', (event) =>
        {
            event.preventDefault();
            dismissed++;
        });
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.closed' });

        expect(dismissed).to.equal(1);
    });

    it('does not raise a dismissed event for the close that follows a payment', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="tok"></paysignal-checkout>`);
        let dismissed = 0;
        el.addEventListener('paysignal-dismissed', (event) =>
        {
            event.preventDefault();
            dismissed++;
        });
        captureNavigation(el);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.completed' });
        paddle.emit({ name: 'checkout.closed' });
        await aTimeout(0);

        expect(dismissed).to.equal(0);
    });
});

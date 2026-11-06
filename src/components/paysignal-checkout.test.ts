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
            return new Response(JSON.stringify({ transactionId: 'txn_1' }));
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
            return new Response(JSON.stringify({ transactionId: 'txn_1', checkoutUrl: 'https://pay.example/1' }));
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
        const el = await fixture<PaySignalCheckout>(html`
            <paysignal-checkout plan="pro" endpoint="/x" checkout-url="https://checkout.example.dev/"></paysignal-checkout>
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
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/x"></paysignal-checkout>`);
        el.fetcher = jsonFetcher({ transactionId: 'cs_1', checkoutUrl: 'https://pay.stripe.example/c/cs_1' });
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
        el.fetcher = jsonFetcher({ transactionId: 'txn_1', checkoutUrl: null });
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

    it('gives up on an endpoint that never answers, and lets the buyer try again', async () =>
    {
        const time = controlTime();
        try
        {
            const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout plan="pro" endpoint="/x"></paysignal-checkout>`);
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
});

// ── choosing the mode ─────────────────────────────────────────────────────────

describe('<paysignal-checkout> choosing its mode', () =>
{
    afterEach(() =>
    {
        delete window.Paddle;
        history.replaceState(null, '', ORIGINAL_URL);
    });

    it('renders nothing while it has neither a plan nor a client token', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout endpoint="/x"></paysignal-checkout>`);
        await aTimeout(0);

        expect(el.textContent?.trim()).to.equal('');
    });

    it('becomes a button with no error when the plan is set after the first render', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout endpoint="/x"></paysignal-checkout>`);
        await aTimeout(0);

        el.plan = 'pro';
        await elementUpdated(el);
        await aTimeout(0);

        expect(button(el).textContent?.trim()).to.equal('Buy');
        expect(alertText(el)).to.equal(undefined);
    });

    it('drops what page mode said when it becomes a button', async () =>
    {
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="" endpoint="/x"></paysignal-checkout>`);
        await waitUntil(() => el.textContent?.includes('Invalid checkout link.'), 'the page never said the link was invalid');

        el.plan = 'pro';
        await elementUpdated(el);

        expect(button(el).textContent?.trim()).to.equal('Buy');
        expect(alertText(el)).to.equal(undefined);
        expect(el.textContent).not.to.contain('Invalid checkout link.');
    });

    it('starts the checkout page when the client token is set after the first render', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout></paysignal-checkout>`);
        await aTimeout(0);
        expect(paddle.opened).to.have.length(0);

        el.clientToken = 'live_tok';
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        expect(paddle.opened[0].transactionId).to.equal('txn_1');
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

/**
 * Gives the history this many entries, and counts the times the component goes back rather than
 * letting it: the test page must stay put. The Navigation API says there is nothing to go back to,
 * as it does when the page before is on another origin, the usual way a buyer arrives.
 */
function stubHistory(length: number): { backs: number }
{
    const seen = { backs: 0 };
    Object.defineProperty(navigationApi(), 'canGoBack', { value: false, configurable: true });
    Object.defineProperty(history, 'length', { value: length, configurable: true });
    Object.defineProperty(history, 'back', { value: () => { seen.backs++; }, configurable: true });
    return seen;
}

function restoreHistory(): void
{
    // Both were set on the instances, so deleting them brings back the browser's own.
    delete (navigationApi() as { canGoBack?: boolean }).canGoBack;
    delete (history as { length?: number }).length;
    delete (history as { back?: () => void }).back;
}

function navigationApi(): object
{
    return (window as unknown as { navigation: object }).navigation;
}

describe('<paysignal-checkout> in page mode', () =>
{
    afterEach(() =>
    {
        delete window.Paddle;
        restoreHistory();
        history.replaceState(null, '', ORIGINAL_URL);
    });

    it('says the link is invalid when it carries no transaction', async () =>
    {
        installFakePaddle();

        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="live_tok"></paysignal-checkout>`);
        await waitUntil(() => el.textContent?.includes('Invalid checkout link.'), 'the page never said the link was invalid');
    });

    it('says the link is invalid when the client token is empty', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });

        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token=""></paysignal-checkout>`);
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

        await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="live_tok"></paysignal-checkout>`);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        expect(paddle.opened[0].transactionId).to.equal('txn_9');
    });

    for (const [token, attribute, sandbox] of [
        ['test_tok', '', true],
        ['live_tok', '', false],
        ['test_tok', 'sandbox="true"', true],
        ['test_tok', 'sandbox', true],
        ['live_tok', 'sandbox="false"', false],
    ] as const)
    {
        it(`${sandbox ? 'uses' : 'does not use'} the sandbox for a ${token} token and ${attribute ? attribute : 'no sandbox attribute'}`, async () =>
        {
            const paddle = installFakePaddle();
            setQuery({ txn_id: 'txn_1' });
            const container = await fixture<HTMLDivElement>(html`<div></div>`);
            container.innerHTML = `<paysignal-checkout client-token="${token}" ${attribute}></paysignal-checkout>`;

            await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

            expect(paddle.environment).to.deep.equal(sandbox ? ['sandbox'] : []);
        });
    }

    for (const [token, attribute, reason] of [
        ['test_tok', 'sandbox="false"', 'The client token is a sandbox token, but sandbox is false.'],
        ['live_tok', 'sandbox="true"', 'The client token is a live token, but sandbox is true.'],
        ['live_tok', 'sandbox', 'The client token is a live token, but sandbox is true.'],
        ['__PADDLE_CLIENT_TOKEN__', '', 'The client token starts with neither test_ nor live_.'],
    ] as const)
    {
        it(`refuses a ${token} token with ${attribute ? attribute : 'no sandbox attribute'} as an invalid link`, async () =>
        {
            const paddle = installFakePaddle();
            setQuery({ txn_id: 'txn_1' });
            const container = await fixture<HTMLDivElement>(html`<div></div>`);
            const errors: CustomEvent[] = [];
            container.addEventListener('paysignal-error', (event) => errors.push(event as CustomEvent));
            container.innerHTML = `<paysignal-checkout client-token="${token}" ${attribute}></paysignal-checkout>`;

            await waitUntil(() => container.textContent?.includes('Invalid checkout link.'), 'the page never said the link was invalid');

            expect(paddle.initialised).to.have.length(0);
            expect(paddle.opened).to.have.length(0);
            expect(errors.map((event) => event.detail.error.message)).to.deep.equal([reason]);
        });
    }

    it('returns the buyer to the return url, product filled in, when the payment completes', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1', product: 'lpdf' });
        const el = await fixture<PaySignalCheckout>(html`
            <paysignal-checkout client-token="live_tok" return-url="https://my.example.dev/{product}/activate"></paysignal-checkout>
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
            <paysignal-checkout client-token="live_tok" return-url="https://my.example.dev/{product}/activate"></paysignal-checkout>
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
            <paysignal-checkout client-token="live_tok" complete-message="Thanks! Open the portal."></paysignal-checkout>
        `);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.completed' });
        await elementUpdated(el);

        expect(el.textContent).to.contain('Thanks! Open the portal.');
    });

    it('raises a dismissed event when the buyer closes the overlay without paying, and cancelling it stops the going back', async () =>
    {
        const seen = stubHistory(3);
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="live_tok"></paysignal-checkout>`);
        let dismissed = 0;
        el.addEventListener('paysignal-dismissed', (event) =>
        {
            event.preventDefault();
            dismissed++;
        });
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.closed' });

        expect(dismissed).to.equal(1);
        expect(seen.backs).to.equal(0);
    });

    it('goes back when the buyer closes the overlay and there is a page to go back to, from another origin too', async () =>
    {
        const seen = stubHistory(3);
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });
        await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="live_tok"></paysignal-checkout>`);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.closed' });

        expect(seen.backs).to.equal(1);
    });

    it('says the checkout is closed, with a button that reopens it, when there is no page to go back to', async () =>
    {
        const seen = stubHistory(1);
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="live_tok"></paysignal-checkout>`);
        await waitUntil(() => paddle.opened.length, 'the overlay was never opened');

        paddle.emit({ name: 'checkout.closed' });
        await waitUntil(() => el.querySelector('button'), 'no reopen button was shown');

        expect(seen.backs).to.equal(0);
        expect(el.querySelector('[role="status"]')?.textContent?.trim()).to.equal('Checkout closed.');
        expect(button(el).textContent?.trim()).to.equal('Reopen checkout');
        await waitUntil(() => document.activeElement === button(el), 'the reopen button never got the focus');

        button(el).click();
        await elementUpdated(el);

        expect(paddle.initialised).to.have.length(1);
        expect(paddle.opened).to.have.length(2);
        expect(paddle.opened[1].transactionId).to.equal('txn_1');
        expect(el.querySelector('button')).to.equal(null);
        expect(el.textContent).to.contain('Starting checkout…');
    });

    it('does not raise a dismissed event for the close that follows a payment', async () =>
    {
        const paddle = installFakePaddle();
        setQuery({ txn_id: 'txn_1' });
        const el = await fixture<PaySignalCheckout>(html`<paysignal-checkout client-token="live_tok"></paysignal-checkout>`);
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

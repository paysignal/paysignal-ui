import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaddleCheckoutHooks, PaddleGlobal } from './paddle.js';

type Event = { name?: string };

function fakePaddle()
{
    let onEvent: (event: Event) => void = () => undefined;
    const paddle = {
        Environment: { set: vi.fn() },
        Initialize: vi.fn((options: { eventCallback: (event: Event) => void }) =>
        {
            onEvent = options.eventCallback;
        }),
        Checkout: { open: vi.fn() },
    };
    return { paddle: paddle as unknown as PaddleGlobal, calls: paddle, emit: (event: Event) => onEvent(event) };
}

function fakeHooks(): PaddleCheckoutHooks
{
    return { onReturn: vi.fn(), onCompletedWithoutReturn: vi.fn(), onDismissed: vi.fn() };
}

const OPTIONS = { clientToken: 'live_token', sandbox: false, transactionId: 'txn_1', returnUrl: 'https://my.example.dev/lpdf/activate?_ptxn=txn_1' };

describe('openPaddleCheckout', () =>
{
    it('initialises Paddle with the token and opens the overlay for the transaction', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const { paddle, calls } = fakePaddle();

        openPaddleCheckout(paddle, OPTIONS, fakeHooks());

        expect(calls.Initialize.mock.calls[0][0]).toMatchObject({ token: 'live_token' });
        expect(calls.Checkout.open).toHaveBeenCalledWith({
            transactionId: 'txn_1',
            settings: { successUrl: OPTIONS.returnUrl },
        });
    });

    it('opens the overlay without a success url when there is no return url', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const { paddle, calls } = fakePaddle();

        openPaddleCheckout(paddle, { ...OPTIONS, returnUrl: undefined }, fakeHooks());

        expect(calls.Checkout.open).toHaveBeenCalledWith({ transactionId: 'txn_1' });
    });

    it('switches Paddle to the sandbox only when asked', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const live = fakePaddle();
        const sandbox = fakePaddle();

        openPaddleCheckout(live.paddle, OPTIONS, fakeHooks());
        openPaddleCheckout(sandbox.paddle, { ...OPTIONS, sandbox: true }, fakeHooks());

        expect(live.calls.Environment.set).not.toHaveBeenCalled();
        expect(sandbox.calls.Environment.set).toHaveBeenCalledWith('sandbox');
    });

    it('sends the buyer to the return url when the payment completes', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const { paddle, emit } = fakePaddle();
        const hooks = fakeHooks();
        openPaddleCheckout(paddle, OPTIONS, hooks);

        emit({ name: 'checkout.completed' });

        expect(hooks.onReturn).toHaveBeenCalledWith(OPTIONS.returnUrl);
        expect(hooks.onCompletedWithoutReturn).not.toHaveBeenCalled();
    });

    it('says so when the payment completes and there is nowhere to send the buyer', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const { paddle, emit } = fakePaddle();
        const hooks = fakeHooks();
        openPaddleCheckout(paddle, { ...OPTIONS, returnUrl: undefined }, hooks);

        emit({ name: 'checkout.completed' });

        expect(hooks.onCompletedWithoutReturn).toHaveBeenCalledOnce();
        expect(hooks.onReturn).not.toHaveBeenCalled();
    });

    it('reports a dismissal when the overlay is closed without paying', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const { paddle, emit } = fakePaddle();
        const hooks = fakeHooks();
        openPaddleCheckout(paddle, OPTIONS, hooks);

        emit({ name: 'checkout.closed' });

        expect(hooks.onDismissed).toHaveBeenCalledOnce();
    });

    it('does not report a dismissal for the close that follows a payment', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const { paddle, emit } = fakePaddle();
        const hooks = fakeHooks();
        openPaddleCheckout(paddle, OPTIONS, hooks);

        emit({ name: 'checkout.completed' });
        emit({ name: 'checkout.closed' });

        expect(hooks.onDismissed).not.toHaveBeenCalled();
    });

    it('opens the overlay again for the same transaction, without initialising Paddle twice', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const { paddle, calls, emit } = fakePaddle();
        const hooks = fakeHooks();
        const checkout = openPaddleCheckout(paddle, OPTIONS, hooks);
        emit({ name: 'checkout.closed' });

        checkout.reopen();

        expect(calls.Initialize).toHaveBeenCalledOnce();
        expect(calls.Checkout.open).toHaveBeenCalledTimes(2);
        expect(calls.Checkout.open.mock.calls[1]).toEqual(calls.Checkout.open.mock.calls[0]);
    });

    it('ignores events it does not know', async () =>
    {
        const { openPaddleCheckout } = await import('./paddle.js');
        const { paddle, emit } = fakePaddle();
        const hooks = fakeHooks();
        openPaddleCheckout(paddle, OPTIONS, hooks);

        emit({ name: 'checkout.loaded' });
        emit({});

        expect(hooks.onReturn).not.toHaveBeenCalled();
        expect(hooks.onDismissed).not.toHaveBeenCalled();
    });
});

describe('tokenEnvironment', () =>
{
    it.each([
        ['test_7d279f61a3499fed520f7cd8c08', 'sandbox'],
        ['live_7d279f61a3499fed520f7cd8c08', 'live'],
        ['__PADDLE_CLIENT_TOKEN__', undefined],
        ['', undefined],
        ['TEST_7d279f61a3499fed520f7cd8c08', undefined],
    ])('reads %j as %s', async (token, environment) =>
    {
        const { tokenEnvironment } = await import('./paddle.js');

        expect(tokenEnvironment(token)).toBe(environment);
    });
});

describe('loadPaddle', () =>
{
    beforeEach(() =>
    {
        vi.resetModules();
        delete window.Paddle;
        document.head.querySelectorAll('script').forEach((script) => script.remove());
    });

    afterEach(() =>
    {
        delete window.Paddle;
    });

    it('uses Paddle when the page already has it', async () =>
    {
        const { loadPaddle } = await import('./paddle.js');
        const { paddle } = fakePaddle();
        window.Paddle = paddle;

        await expect(loadPaddle()).resolves.toBe(paddle);
        expect(document.head.querySelector('script')).toBeNull();
    });

    it('loads Paddle.js from Paddles CDN once, however many callers ask', async () =>
    {
        const { loadPaddle } = await import('./paddle.js');
        const first = loadPaddle();
        const second = loadPaddle();

        const scripts = document.head.querySelectorAll('script');
        expect(scripts).toHaveLength(1);
        expect(scripts[0].src).toBe('https://cdn.paddle.com/paddle/v2/paddle.js');

        const { paddle } = fakePaddle();
        window.Paddle = paddle;
        scripts[0].dispatchEvent(new window.Event('load'));

        await expect(first).resolves.toBe(paddle);
        await expect(second).resolves.toBe(paddle);
    });

    it('fails when the script cannot be loaded, and can be tried again', async () =>
    {
        const { loadPaddle } = await import('./paddle.js');
        const first = loadPaddle();
        document.head.querySelector('script')!.dispatchEvent(new window.Event('error'));

        await expect(first).rejects.toThrow(/could not be loaded/);

        const retry = loadPaddle();
        expect(document.head.querySelectorAll('script')).toHaveLength(1);
        const { paddle } = fakePaddle();
        window.Paddle = paddle;
        document.head.querySelector('script')!.dispatchEvent(new window.Event('load'));
        await expect(retry).resolves.toBe(paddle);
    });

    it('fails when the script loads but Paddle is not defined', async () =>
    {
        const { loadPaddle } = await import('./paddle.js');
        const pending = loadPaddle();

        document.head.querySelector('script')!.dispatchEvent(new window.Event('load'));

        await expect(pending).rejects.toThrow(/did not define Paddle/);
    });
});

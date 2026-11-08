import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestCheckoutSession, requestPortalSession, type Fetcher } from './api.js';
import { PaySignalUiError } from './errors.js';

function answering(body: unknown, init: ResponseInit = {}): Fetcher
{
    return vi.fn(async () => new Response(JSON.stringify(body), { status: 200, ...init })) as unknown as Fetcher;
}

describe('requestCheckoutSession', () =>
{
    it('posts the body as JSON with same-origin credentials', async () =>
    {
        const fetcher = answering({ transactionId: 'txn_1' });

        await requestCheckoutSession('/api/checkout', { item: 'pro' }, fetcher);

        const [url, init] = vi.mocked(fetcher).mock.calls[0];
        expect(url).toBe('/api/checkout');
        expect(init?.method).toBe('POST');
        expect(init?.credentials).toBe('same-origin');
        expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
        expect(JSON.parse(init?.body as string)).toEqual({ item: 'pro' });
    });

    it('returns the transaction and the providers page', async () =>
    {
        const session = await requestCheckoutSession(
            '/api/checkout', { item: 'pro' }, answering({ transactionId: 'cs_1', checkoutUrl: 'https://pay.example/cs_1' }));

        expect(session).toEqual({ transactionId: 'cs_1', checkoutUrl: 'https://pay.example/cs_1' });
    });

    it('accepts a null checkoutUrl, which is what Paddle gets', async () =>
    {
        const session = await requestCheckoutSession('/api/checkout', {}, answering({ transactionId: 'txn_1', checkoutUrl: null }));

        expect(session.checkoutUrl).toBeNull();
    });

    it('fails with the status when the endpoint refuses', async () =>
    {
        const fetcher = answering({ title: 'Forbidden' }, { status: 403 });

        const error = await requestCheckoutSession('/api/checkout', {}, fetcher).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(PaySignalUiError);
        expect((error as PaySignalUiError).status).toBe(403);
    });

    it('fails and keeps the cause when the endpoint cannot be reached', async () =>
    {
        const network = new TypeError('Failed to fetch');
        const fetcher = vi.fn(async () => { throw network; }) as unknown as Fetcher;

        const error = await requestCheckoutSession('/api/checkout', {}, fetcher).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(PaySignalUiError);
        expect((error as PaySignalUiError).cause).toBe(network);
    });

    it('fails when the answer is not JSON', async () =>
    {
        const fetcher = vi.fn(async () => new Response('<html>', { status: 200 })) as unknown as Fetcher;

        await expect(requestCheckoutSession('/api/checkout', {}, fetcher)).rejects.toThrow(/did not answer with JSON/);
    });

    it.each([
        [{}],
        [{ transactionId: '' }],
        [{ transactionId: 5 }],
        [{ transactionId: 'txn_1', checkoutUrl: 5 }],
        [{ txn_id: 'txn_1', checkout_url: null }],
        [null],
        [['txn_1']],
    ])('fails when the answer is %j', async (answer) =>
    {
        await expect(requestCheckoutSession('/api/checkout', {}, answering(answer))).rejects.toThrow(/unexpected shape/);
    });
});

describe('the time limit', () =>
{
    /** Stands in for AbortSignal.timeout, so a test can make the time pass at once. */
    function controlTime(): { requested: number[]; elapse(): void }
    {
        const requested: number[] = [];
        const deadlines: AbortController[] = [];
        vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) =>
        {
            requested.push(ms);
            const deadline = new AbortController();
            deadlines.push(deadline);
            return deadline.signal;
        });
        return {
            requested,
            elapse: () => deadlines.forEach((deadline) => deadline.abort(new DOMException('signal timed out', 'TimeoutError'))),
        };
    }

    /** An endpoint that never answers, and doesn't listen to the signal either. */
    const hung = vi.fn(() => new Promise<Response>(() => undefined)) as unknown as Fetcher;

    afterEach(() =>
    {
        vi.restoreAllMocks();
    });

    it('is 20 seconds, and the fetcher gets its signal', async () =>
    {
        const time = controlTime();
        const fetcher = answering({ transactionId: 'txn_1' });

        await requestCheckoutSession('/api/checkout', {}, fetcher);

        expect(time.requested).toEqual([20_000]);
        expect(vi.mocked(fetcher).mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
    });

    it('gives up on an endpoint that never answers', async () =>
    {
        const time = controlTime();
        const pending = requestCheckoutSession('/api/checkout', {}, hung).catch((e: unknown) => e);

        time.elapse();
        const error = await pending;

        expect(error).toBeInstanceOf(PaySignalUiError);
        expect((error as PaySignalUiError).message).toBe('/api/checkout did not answer within 20 seconds.');
        expect((error as PaySignalUiError).status).toBeUndefined();
    });

    it('gives up on an answer whose body never arrives', async () =>
    {
        const time = controlTime();
        const endless = new ReadableStream<Uint8Array>({ start: () => undefined });
        const fetcher = vi.fn(async () => new Response(endless, { status: 200 })) as unknown as Fetcher;
        const pending = requestPortalSession('/api/portal', {}, fetcher).catch((e: unknown) => e);

        await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
        time.elapse();
        const error = await pending;

        expect((error as PaySignalUiError).message).toMatch(/did not answer within 20 seconds/);
        expect((error as PaySignalUiError).status).toBeUndefined();
    });
});

describe('requestPortalSession', () =>
{
    it('returns the portal url', async () =>
    {
        const session = await requestPortalSession('/api/portal', {}, answering({ portalUrl: 'https://paddle.example/p' }));

        expect(session).toEqual({ portalUrl: 'https://paddle.example/p' });
    });

    it.each([[{}], [{ portalUrl: '' }], [{ portalUrl: 1 }]])('fails when the answer is %j', async (answer) =>
    {
        await expect(requestPortalSession('/api/portal', {}, answering(answer))).rejects.toThrow(/unexpected shape/);
    });
});

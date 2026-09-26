import { describe, expect, it, vi } from 'vitest';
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
        const fetcher = answering({ txn_id: 'txn_1' });

        await requestCheckoutSession('/api/checkout', { plan: 'pro' }, fetcher);

        const [url, init] = vi.mocked(fetcher).mock.calls[0];
        expect(url).toBe('/api/checkout');
        expect(init?.method).toBe('POST');
        expect(init?.credentials).toBe('same-origin');
        expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
        expect(JSON.parse(init?.body as string)).toEqual({ plan: 'pro' });
    });

    it('returns the transaction and the providers page', async () =>
    {
        const session = await requestCheckoutSession(
            '/api/checkout', { plan: 'pro' }, answering({ txn_id: 'cs_1', checkout_url: 'https://pay.example/cs_1' }));

        expect(session).toEqual({ txn_id: 'cs_1', checkout_url: 'https://pay.example/cs_1' });
    });

    it('accepts a null checkout_url, which is what Paddle gets', async () =>
    {
        const session = await requestCheckoutSession('/api/checkout', {}, answering({ txn_id: 'txn_1', checkout_url: null }));

        expect(session.checkout_url).toBeNull();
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
        [{ txn_id: '' }],
        [{ txn_id: 5 }],
        [{ txn_id: 'txn_1', checkout_url: 5 }],
        [null],
        [['txn_1']],
    ])('fails when the answer is %j', async (answer) =>
    {
        await expect(requestCheckoutSession('/api/checkout', {}, answering(answer))).rejects.toThrow(/unexpected shape/);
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

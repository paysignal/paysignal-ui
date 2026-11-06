import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_HEADER, adminApi } from './admin-api.js';

function stubFetch(): ReturnType<typeof vi.fn>
{
    const fetch = vi.fn(async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetch);
    return fetch;
}

const headersOf = (fetch: ReturnType<typeof vi.fn>): Headers => new Headers((fetch.mock.calls[0][1] as RequestInit | undefined)?.headers);

afterEach(() =>
{
    vi.unstubAllGlobals();
});

describe('adminApi', () =>
{
    it('sends the admin header on a call that changes something', async () =>
    {
        const fetch = stubFetch();

        await adminApi.postJson('test-events', { provider: 'paddle', eventType: 'transaction.completed' });

        expect(headersOf(fetch).get(ADMIN_HEADER)).toBe('1');
        expect(headersOf(fetch).get('Content-Type')).toBe('application/json');
    });

    it('sends no admin header on a read', async () =>
    {
        const fetch = stubFetch();

        await adminApi.getJson('pulse');

        expect(headersOf(fetch).has(ADMIN_HEADER)).toBe(false);
    });

    it('takes the app root the server filled in, and "/" when it filled in none', () =>
    {
        adminApi.init('', '', '/myapp/');
        expect(adminApi.appRoot).toBe('/myapp/');

        adminApi.init('', '', '');
        expect(adminApi.appRoot).toBe('/');
    });
});

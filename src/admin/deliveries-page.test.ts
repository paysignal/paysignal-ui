import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminApi, type JsonResult } from './admin-api.js';
import type { DeliveriesResponse, DeliveryEntry } from './deliveries-model.js';
import './deliveries-page.js';

// The page under jsdom, with the API replaced by answers the test releases in the order it chooses.

const entry = (eventId: string): DeliveryEntry => ({
    id: `entry-${eventId}`,
    provider: 'paddle',
    receivedAt: '2026-09-28T12:00:00Z',
    outcome: 'accepted',
    eventId,
    eventType: 'transaction.completed',
    occurredAt: null,
    rejection: null,
    signal: null,
    refs: null,
    detail: null,
    handlers: [],
    links: [],
});

const answer = (eventId: string): JsonResult<DeliveriesResponse> => ({ ok: true, data: { entries: [entry(eventId)], next: null } });

let pending: Map<string, (result: JsonResult<DeliveriesResponse>) => void>;

beforeEach(() =>
{
    pending = new Map();
    vi.spyOn(adminApi, 'getJson').mockImplementation(path =>
        new Promise(resolve => pending.set(path, resolve as (result: JsonResult<DeliveriesResponse>) => void)) as never);
    history.replaceState({}, '', '/deliveries');
});

afterEach(() =>
{
    document.body.replaceChildren();
    vi.restoreAllMocks();
});

async function settle(page: HTMLElement & { updateComplete: Promise<boolean> }): Promise<void>
{
    await new Promise(resolve => setTimeout(resolve, 0));
    await page.updateComplete;
}

function moveTo(search: string): void
{
    history.pushState({}, '', `/deliveries${search}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
}

describe('the Deliveries page', () =>
{
    it('shows only the latest answer when an earlier one arrives last', async () =>
    {
        const page = document.createElement('paysignal-deliveries-page');
        document.body.append(page);
        moveTo('?subscription=sub_b');

        // Filter B's answer comes first, then the slower one for the unfiltered list asked for before it.
        pending.get('deliveries?subscription=sub_b')!(answer('evt_for_b'));
        await settle(page);
        pending.get('deliveries')!(answer('evt_before_the_filter'));
        await settle(page);

        expect(page.textContent).toContain('evt_for_b');
        expect(page.textContent).not.toContain('evt_before_the_filter');
        expect(page.textContent).toContain('Showing deliveries for subscription sub_b');
    });

    it('drops an answer that arrives after the page was left', async () =>
    {
        const page = document.createElement('paysignal-deliveries-page');
        document.body.append(page);
        page.remove();

        pending.get('deliveries')!(answer('evt_late'));
        await settle(page);

        expect(page.textContent).not.toContain('evt_late');
    });

    it('filters an id from a row under that row\'s provider', async () =>
    {
        const page = document.createElement('paysignal-deliveries-page');
        document.body.append(page);
        pending.get('deliveries')!(answer('evt_1'));
        await settle(page);

        page.querySelector<HTMLElement>('tr.admin-table__row')!.click();
        await settle(page);
        page.querySelector<HTMLButtonElement>('button.admin-idlink')!.click();
        await settle(page);

        expect(new URLSearchParams(location.search).get('provider')).toBe('paddle');
        expect(pending.has('deliveries?event=evt_1&provider=paddle')).toBe(true);
    });
});

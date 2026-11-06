import { expect, fixture, html } from '@open-wc/testing';
import { adminApi, type JsonResult } from './admin-api.js';
import type { DeliveriesResponse, DeliveryEntry } from './deliveries-model.js';
import './deliveries-page.js';
import type { PaySignalDeliveriesPage } from './deliveries-page.js';

// The page in a real browser, with the API replaced by answers the test releases in the order it chooses.

type Answer = (result: JsonResult<DeliveriesResponse>) => void;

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

const realGetJson = adminApi.getJson;
const startingAddress = location.href;
let pending: Map<string, Answer>;

function release(path: string, result: JsonResult<DeliveriesResponse>): void
{
    const resolve = pending.get(path);
    if (!resolve) throw new Error(`The page never asked for ${path}; it asked for ${[...pending.keys()].join(', ')}.`);
    resolve(result);
}

async function settle(page: PaySignalDeliveriesPage): Promise<void>
{
    await new Promise(resolve => setTimeout(resolve, 0));
    await page.updateComplete;
}

function moveTo(search: string): void
{
    history.pushState({}, '', `/deliveries${search}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
}

describe('paysignal-deliveries-page', () =>
{
    beforeEach(() =>
    {
        pending = new Map();
        adminApi.getJson = (<T>(path: string) =>
            new Promise<JsonResult<T>>(resolve => pending.set(path, resolve as unknown as Answer))) as typeof adminApi.getJson;
        history.replaceState({}, '', '/deliveries');
    });

    afterEach(() =>
    {
        adminApi.getJson = realGetJson;
        history.replaceState({}, '', startingAddress);
    });

    it('shows only the latest answer when an earlier one arrives last', async () =>
    {
        const page = await fixture<PaySignalDeliveriesPage>(html`<paysignal-deliveries-page></paysignal-deliveries-page>`);
        moveTo('?subscription=sub_b');

        // Filter B's answer comes first, then the slower one for the unfiltered list asked for before it.
        release('deliveries?subscription=sub_b', answer('evt_for_b'));
        await settle(page);
        release('deliveries', answer('evt_before_the_filter'));
        await settle(page);

        expect(page.textContent).to.contain('evt_for_b');
        expect(page.textContent).not.to.contain('evt_before_the_filter');
        expect(page.textContent).to.contain('Showing deliveries for subscription sub_b');
    });

    it('drops an answer that arrives after the page was left', async () =>
    {
        const page = await fixture<PaySignalDeliveriesPage>(html`<paysignal-deliveries-page></paysignal-deliveries-page>`);
        page.remove();

        release('deliveries', answer('evt_late'));
        await settle(page);

        expect(page.textContent).not.to.contain('evt_late');
    });

    it('filters an id from a row under that row\'s provider', async () =>
    {
        const page = await fixture<PaySignalDeliveriesPage>(html`<paysignal-deliveries-page></paysignal-deliveries-page>`);
        release('deliveries', answer('evt_1'));
        await settle(page);

        page.querySelector<HTMLElement>('tr.admin-table__row')!.click();
        await settle(page);
        page.querySelector<HTMLButtonElement>('button.admin-idlink')!.click();
        await settle(page);

        expect(new URLSearchParams(location.search).get('provider')).to.equal('paddle');
        expect(pending.has('deliveries?event=evt_1&provider=paddle')).to.equal(true);
    });
});

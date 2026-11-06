import { describe, expect, it } from 'vitest';
import { describeFilter, filterQuery, LINK_TYPE_PATTERN, readFilter, sameFilter } from './deliveries-filter.js';

describe('readFilter', () =>
{
    it('reads an id filter by its own name', () =>
    {
        expect(readFilter(new URLSearchParams('subscription=sub_1'))).toEqual({ kind: 'subscription', value: 'sub_1' });
        expect(readFilter(new URLSearchParams('event=evt_1'))).toEqual({ kind: 'event', value: 'evt_1' });
    });

    it('reads the provider an id is from, when the address names one', () =>
    {
        expect(readFilter(new URLSearchParams('event=evt_1&provider=paddle')))
            .toEqual({ kind: 'event', value: 'evt_1', provider: 'paddle' });
    });

    it('reads a link with its id, or its type alone', () =>
    {
        expect(readFilter(new URLSearchParams('linkType=license&linkId=L-1')))
            .toEqual({ kind: 'link', value: 'license', linkId: 'L-1' });
        expect(readFilter(new URLSearchParams('linkType=license'))).toEqual({ kind: 'link', value: 'license' });
    });

    it('reads no filter from an address without one, or with only blanks', () =>
    {
        expect(readFilter(new URLSearchParams(''))).toBeUndefined();
        expect(readFilter(new URLSearchParams('subscription=%20&cursor=x'))).toBeUndefined();
    });
});

describe('filterQuery', () =>
{
    it('round-trips through readFilter', () =>
    {
        const filters = [
            { kind: 'customer', value: 'ctm_1' },
            { kind: 'transaction', value: 'txn_1', provider: 'paddle' },
            { kind: 'link', value: 'license', linkId: 'L 1/2' },
            { kind: 'link', value: 'license' },
        ] as const;

        for (const filter of filters)
            expect(readFilter(new URLSearchParams(filterQuery(filter)))).toEqual(filter);
    });

    it('is empty for no filter', () =>
    {
        expect(filterQuery(undefined)).toBe('');
    });
});

describe('describeFilter', () =>
{
    it('names what the page is showing', () =>
    {
        expect(describeFilter({ kind: 'subscription', value: 'sub_1' })).toBe('subscription sub_1');
        expect(describeFilter({ kind: 'link', value: 'license', linkId: 'L-1' })).toBe('license L-1');
        expect(describeFilter({ kind: 'link', value: 'license' })).toBe('every license');
    });
});

describe('sameFilter', () =>
{
    it('compares by what the filter asks for', () =>
    {
        expect(sameFilter({ kind: 'event', value: 'evt_1' }, { kind: 'event', value: 'evt_1' })).toBe(true);
        expect(sameFilter({ kind: 'event', value: 'evt_1' }, undefined)).toBe(false);
        expect(sameFilter(undefined, undefined)).toBe(true);
    });
});

describe('LINK_TYPE_PATTERN', () =>
{
    // The browser anchors an input's pattern at both ends, and compiles it with the v flag.
    const matches = (value: string) => new RegExp(`^(?:${LINK_TYPE_PATTERN})$`, 'v').test(value);

    it('takes the link types the server takes', () =>
    {
        expect(['license', 'account-member', 'seat_2'].every(matches)).toBe(true);
    });

    it('refuses the ones it refuses', () =>
    {
        expect(['License', '1license', 'license#2', 'a'.repeat(33)].some(matches)).toBe(false);
    });
});

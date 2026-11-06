// The Deliveries page's one filter, as it sits in the page's address and in the API's query: the same
// parameter names in both, so a filtered view is a link that can be shared or reloaded.

export type FilterKind = 'subscription' | 'transaction' | 'customer' | 'event' | 'link';

export interface DeliveryFilter
{
    kind: FilterKind;
    /** The id filtered on; for a link, its type. */
    value: string;
    /** For a link, the record's id, or undefined for every record of the type. */
    linkId?: string;
    /** For an id, the provider it is the id of, or undefined for the provider the app calls by default.
     *  A link names the app's own record, which no provider owns. */
    provider?: string;
}

/** The kinds in the order the page offers them, with the words it shows. */
export const FILTER_KINDS: readonly { kind: FilterKind; label: string; placeholder: string }[] = [
    { kind: 'subscription', label: 'Subscription', placeholder: 'sub_…' },
    { kind: 'transaction', label: 'Transaction', placeholder: 'txn_…' },
    { kind: 'customer', label: 'Customer', placeholder: 'ctm_…' },
    { kind: 'event', label: 'Event', placeholder: 'evt_…' },
    { kind: 'link', label: 'Linked record', placeholder: 'Type, such as license' },
];

/** A link type as the server takes it: a letter, then letters, digits, "-" or "_", lowercase, 32 at most. */
export const LINK_TYPE_PATTERN = '[a-z][a-z0-9_\\-]{0,31}';

const ID_KINDS: readonly FilterKind[] = ['subscription', 'transaction', 'customer', 'event'];

/** The filter an address names, or undefined for none. The first one wins if it names several; the
 *  server would refuse the combination, and the page never builds one. */
export function readFilter(params: URLSearchParams): DeliveryFilter | undefined
{
    const linkType = params.get('linkType')?.trim();
    if (linkType)
    {
        const linkId = params.get('linkId')?.trim();
        return linkId ? { kind: 'link', value: linkType, linkId } : { kind: 'link', value: linkType };
    }

    const provider = params.get('provider')?.trim();
    for (const kind of ID_KINDS)
    {
        const value = params.get(kind)?.trim();
        if (value) return provider ? { kind, value, provider } : { kind, value };
    }

    return undefined;
}

/** The query string for a filter, without the "?"; empty for none. */
export function filterQuery(filter: DeliveryFilter | undefined): string
{
    if (!filter) return '';

    const params = new URLSearchParams();
    if (filter.kind === 'link')
    {
        params.set('linkType', filter.value);
        if (filter.linkId) params.set('linkId', filter.linkId);
    }
    else
    {
        params.set(filter.kind, filter.value);
        if (filter.provider) params.set('provider', filter.provider);
    }

    return params.toString();
}

/** Words for what a filter shows, such as "subscription sub_1" or "every license". */
export function describeFilter(filter: DeliveryFilter): string
{
    if (filter.kind === 'link')
        return filter.linkId ? `${filter.value} ${filter.linkId}` : `every ${filter.value}`;

    return `${filter.kind} ${filter.value}`;
}

export function sameFilter(a: DeliveryFilter | undefined, b: DeliveryFilter | undefined): boolean
{
    return filterQuery(a) === filterQuery(b);
}

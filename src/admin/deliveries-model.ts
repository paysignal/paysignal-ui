// What the Deliveries API sends, and the words the page shows for it. Kept apart from the element so the
// wording can be tested without a browser.

export type Outcome = 'accepted' | 'ignored' | 'rejected' | 'unknown-provider' | 'handler-failed';

export type Rejection = 'secret-not-configured' | 'no-signature' | 'malformed' | 'stale' | 'mismatch';

export interface HandlerOutcome
{
    handler: string;
    succeeded: boolean;
    error: string | null;
}

export interface DeliveryLink
{
    type: string;
    id: string;
    /** The app's own page for the record, when it named one with LinkTo. */
    url: string | null;
}

export interface PaymentRefs
{
    transactionId: string | null;
    subscriptionId: string | null;
    customerId: string | null;
    adjustmentId: string | null;
}

export interface DeliveryEntry
{
    id: string;
    provider: string;
    receivedAt: string;
    outcome: Outcome;
    eventId: string | null;
    eventType: string | null;
    occurredAt: string | null;
    rejection: Rejection | null;
    signal: string | null;
    refs: PaymentRefs | null;
    detail: string | null;
    handlers: HandlerOutcome[];
    links: DeliveryLink[];
}

export interface DeliveriesResponse
{
    entries: DeliveryEntry[];
    next: string | null;
}

export type Tone = 'ok' | 'muted' | 'danger';

const OUTCOMES: Record<Outcome, { label: string; tone: Tone }> = {
    'accepted': { label: 'Accepted', tone: 'ok' },
    'ignored': { label: 'Ignored', tone: 'muted' },
    'rejected': { label: 'Rejected', tone: 'danger' },
    'unknown-provider': { label: 'Unknown provider', tone: 'danger' },
    'handler-failed': { label: 'Handler failed', tone: 'danger' },
};

export function outcomeLabel(outcome: Outcome): string
{
    return OUTCOMES[outcome]?.label ?? outcome;
}

export function outcomeTone(outcome: Outcome): Tone
{
    return OUTCOMES[outcome]?.tone ?? 'muted';
}

const REJECTIONS: Record<Rejection, string> = {
    'secret-not-configured': 'No webhook secret is configured',
    'no-signature': 'No signature',
    'malformed': 'Malformed signature',
    'stale': 'Stale timestamp',
    'mismatch': 'Signature mismatch (wrong secret)',
};

export function rejectionLabel(rejection: Rejection): string
{
    return REJECTIONS[rejection] ?? rejection;
}

/** "2 ran", "1 of 2 failed", or empty when none ran. */
export function handlersSummary(handlers: readonly HandlerOutcome[]): string
{
    if (handlers.length === 0) return '';

    const failed = handlers.filter(h => !h.succeeded).length;
    return failed === 0 ? `${handlers.length} ran` : `${failed} of ${handlers.length} failed`;
}

/** How long after the provider says the event happened it arrived: "4 s", "12 min", "3 h 5 min", "2 d". */
export function lagText(occurredAt: string, receivedAt: string): string
{
    const ms = new Date(receivedAt).getTime() - new Date(occurredAt).getTime();
    if (Number.isNaN(ms)) return '';

    // The provider's clock ahead of the app's: worth saying, since it is what makes signatures go stale.
    if (ms < 0) return 'before it happened, by the clocks (skew)';

    const seconds = Math.round(ms / 1000);
    if (seconds < 1) return 'under a second';
    if (seconds < 60) return `${seconds} s`;

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;

    return `${Math.floor(hours / 24)} d`;
}

/** The reader's own local time, with its zone named, so it can be set beside Pulse's UTC days or a
 *  colleague's screen in another zone. */
export function formatTime(iso: string): string
{
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { timeZoneName: 'short' });
}

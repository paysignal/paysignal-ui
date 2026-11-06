// What the Pulse API sends, and the words the page shows for it.

export interface PulseDay
{
    date: string;
    total: number;
    byOutcome: Record<string, number>;
    bySignal: Record<string, number>;
}

/** Over each event's first attempt only, so a retry or a replay hours later is not counted as lag. */
export interface PulseLag
{
    count: number;
    medianSeconds: number;
    p95Seconds: number;
}

export interface PulseReport
{
    lastDeliveryAt: string | null;
    windowDays: number;
    days: PulseDay[];
    lag: PulseLag | null;
    truncated: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Mon 22", read from the date's own digits rather than a parsed Date, so no local timezone can shift it a day. */
export function dayLabel(date: string): string
{
    const [year, month, day] = date.split('-').map(Number);
    if (!year || !month || !day) return date;

    return `${WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]} ${day}`;
}

/** "4 s", "12 min", "3 h 5 min", "2 d" — the same buckets Deliveries uses for arrival lag. */
export function durationText(totalSeconds: number): string
{
    const seconds = Math.round(Math.max(0, totalSeconds));
    if (seconds < 1) return 'under a second';
    if (seconds < 60) return `${seconds} s`;

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;

    return `${Math.floor(hours / 24)} d`;
}

export function sinceText(iso: string, now: number = Date.now()): string
{
    const ms = now - new Date(iso).getTime();
    return Number.isNaN(ms) ? '' : `${durationText(ms / 1000)} ago`;
}

/** A day's counts, for a bar's tooltip: "2026-09-28 UTC: 5 — 3 accepted, 2 ignored", or "no deliveries".
 *  The server counts by UTC day, which is not the reader's own day everywhere. */
export function dayDetail(day: PulseDay): string
{
    if (day.total === 0) return `${day.date} UTC: no deliveries`;

    const byOutcome = Object.entries(day.byOutcome).map(([outcome, count]) => `${count} ${outcome}`).join(', ');
    return `${day.date} UTC: ${day.total} — ${byOutcome}`;
}

/** "4 s typically, 95% within 2 min": the median and the 95th percentile. */
export function lagSummary(lag: PulseLag): string
{
    return `${durationText(lag.medianSeconds)} typically, 95% within ${durationText(lag.p95Seconds)}`;
}

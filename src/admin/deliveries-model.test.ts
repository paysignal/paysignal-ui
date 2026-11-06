import { describe, expect, it } from 'vitest';
import { formatTime, handlersSummary, lagText, outcomeLabel, outcomeTone, rejectionLabel } from './deliveries-model.js';

describe('outcomes', () =>
{
    it('reads every outcome the server sends', () =>
    {
        expect(outcomeLabel('handler-failed')).toBe('Handler failed');
        expect(outcomeLabel('unknown-provider')).toBe('Unknown provider');
    });

    it('marks the ones that need someone to act', () =>
    {
        expect(outcomeTone('accepted')).toBe('ok');
        expect(outcomeTone('ignored')).toBe('muted');
        expect(outcomeTone('rejected')).toBe('danger');
        expect(outcomeTone('unknown-provider')).toBe('danger');
        expect(outcomeTone('handler-failed')).toBe('danger');
    });

    it('says what a rejection points at', () =>
    {
        expect(rejectionLabel('mismatch')).toBe('Signature mismatch (wrong secret)');
        expect(rejectionLabel('stale')).toBe('Stale timestamp');
    });
});

describe('handlersSummary', () =>
{
    it('is empty when no handler ran', () =>
    {
        expect(handlersSummary([])).toBe('');
    });

    it('counts the handlers, and the failures when there are any', () =>
    {
        const ok = { handler: 'A', succeeded: true, error: null };
        const failed = { handler: 'B', succeeded: false, error: 'TimeoutException' };

        expect(handlersSummary([ok, ok])).toBe('2 ran');
        expect(handlersSummary([ok, failed])).toBe('1 of 2 failed');
    });
});

describe('lagText', () =>
{
    const at = (seconds: number) => new Date(Date.UTC(2026, 8, 28, 12, 0, 0) + seconds * 1000).toISOString();

    it('reads in the largest unit that fits', () =>
    {
        expect(lagText(at(0), at(0.2))).toBe('under a second');
        expect(lagText(at(0), at(4))).toBe('4 s');
        expect(lagText(at(0), at(12 * 60 + 5))).toBe('12 min');
        expect(lagText(at(0), at(3 * 3600))).toBe('3 h');
        expect(lagText(at(0), at(3 * 3600 + 5 * 60))).toBe('3 h 5 min');
        expect(lagText(at(0), at(2 * 86400 + 60))).toBe('2 d');
    });

    it('says so when the provider clock is ahead of the app', () =>
    {
        expect(lagText(at(5), at(0))).toBe('before it happened, by the clocks (skew)');
    });

    it('is empty for a time it cannot read', () =>
    {
        expect(lagText('not a time', at(0))).toBe('');
    });
});

describe('formatTime', () =>
{
    it('names the zone the time is shown in', () =>
    {
        const time = '2026-09-28T21:00:00Z';
        const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
            .formatToParts(new Date(time)).find(part => part.type === 'timeZoneName')!.value;

        expect(formatTime(time)).toContain(zone);
    });

    it('returns a time it cannot read unchanged', () =>
    {
        expect(formatTime('not-a-time')).toBe('not-a-time');
    });
});

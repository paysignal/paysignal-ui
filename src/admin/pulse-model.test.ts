import { describe, expect, it } from 'vitest';
import { dayDetail, dayLabel, durationText, lagSummary, type PulseDay, sinceText } from './pulse-model.js';

describe('dayLabel', () =>
{
    it('reads the weekday from the date itself, not a locale-parsed one', () =>
    {
        expect(dayLabel('2026-09-28')).toBe('Mon 28');
    });

    it('an unreadable date is returned unchanged', () =>
    {
        expect(dayLabel('not-a-date')).toBe('not-a-date');
    });
});

describe('durationText', () =>
{
    it('buckets like the Deliveries page does for lag', () =>
    {
        expect(durationText(0.4)).toBe('under a second');
        expect(durationText(4)).toBe('4 s');
        expect(durationText(120)).toBe('2 min');
        expect(durationText(3 * 3600 + 5 * 60)).toBe('3 h 5 min');
        expect(durationText(3 * 3600)).toBe('3 h');
        expect(durationText(2 * 86400)).toBe('2 d');
    });

    it('never goes negative', () =>
    {
        expect(durationText(-5)).toBe('under a second');
    });
});

describe('sinceText', () =>
{
    it('says how long ago, using the duration buckets', () =>
    {
        const now = new Date('2026-09-28T12:05:00Z').getTime();

        expect(sinceText('2026-09-28T12:00:00Z', now)).toBe('5 min ago');
    });

    it('an unreadable time is blank', () =>
    {
        expect(sinceText('not-a-time')).toBe('');
    });
});

describe('dayDetail', () =>
{
    it('lists the outcome breakdown when there were deliveries', () =>
    {
        const day: PulseDay = { date: '2026-09-28', total: 3, byOutcome: { accepted: 2, ignored: 1 }, bySignal: {} };

        expect(dayDetail(day)).toBe('2026-09-28 UTC: 3 — 2 accepted, 1 ignored');
    });

    it('says so when there were none', () =>
    {
        const day: PulseDay = { date: '2026-09-28', total: 0, byOutcome: {}, bySignal: {} };

        expect(dayDetail(day)).toBe('2026-09-28 UTC: no deliveries');
    });
});

describe('lagSummary', () =>
{
    it('gives the median and the 95th percentile, never a maximum', () =>
    {
        expect(lagSummary({ count: 20, medianSeconds: 4, p95Seconds: 130 })).toBe('4 s typically, 95% within 2 min');
    });
});

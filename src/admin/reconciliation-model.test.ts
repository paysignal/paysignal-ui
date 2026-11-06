import { describe, expect, it } from 'vitest';
import { flagLabel, reconciliationSummary, type ReconciliationFlag, type ReconciliationReport } from './reconciliation-model.js';
import type { SetupFinding } from './setup-model.js';

const finding = (status: SetupFinding['status']): SetupFinding => ({ title: 't', status, detail: 'd', items: [] });

const flag = (kind: ReconciliationFlag['kind'] = 'rejected'): ReconciliationFlag =>
    ({ kind, at: '2026-09-28T00:00:00Z', eventId: null, eventType: null, detail: 'd' });

const report = (findings: SetupFinding[], flags: ReconciliationFlag[] = []): ReconciliationReport => ({
    provider: 'paddle',
    windowStart: '2026-09-21T00:00:00Z',
    windowEnd: '2026-09-28T00:00:00Z',
    findings,
    flags,
});

describe('reconciliationSummary', () =>
{
    it('is no mismatches when the check ran and found nothing', () =>
    {
        expect(reconciliationSummary(report([finding('ok')]))).toEqual({ text: 'No mismatches', status: 'ok' });
    });

    it('counts the flags when the check ran', () =>
    {
        expect(reconciliationSummary(report([finding('ok')], [flag(), flag('handler-failed')])))
            .toEqual({ text: '2 mismatches', status: 'problem' });
    });

    it('says one mismatch in the singular', () =>
    {
        expect(reconciliationSummary(report([finding('ok')], [flag()]))).toEqual({ text: '1 mismatch', status: 'problem' });
    });

    it('is incomplete, not all clear, when a warning says part of the window was not compared', () =>
    {
        expect(reconciliationSummary(report([finding('ok'), finding('warning')]))).toEqual({ text: 'Incomplete', status: 'warning' });
    });

    it('still counts the flags when incomplete, and says so', () =>
    {
        expect(reconciliationSummary(report([finding('ok'), finding('warning')], [flag()])))
            .toEqual({ text: '1 mismatch, incomplete', status: 'problem' });
    });

    it('a problem finding means the check could not run, whatever the flags say', () =>
    {
        expect(reconciliationSummary(report([finding('problem')]))).toEqual({ text: 'Could not run', status: 'problem' });
    });
});

describe('flagLabel', () =>
{
    it('names every kind the server sends', () =>
    {
        expect(flagLabel('event-never-sent')).toBe('Never sent');
        expect(flagLabel('delivered-not-logged')).toBe('Delivered, not logged');
        expect(flagLabel('rejected')).toBe('Rejected');
        expect(flagLabel('handler-failed')).toBe('Handler failed');
    });
});

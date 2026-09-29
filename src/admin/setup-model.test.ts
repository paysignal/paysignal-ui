import { describe, expect, it } from 'vitest';
import { providerName, reportSummary, statusLabel, statusTone, type SetupFinding, type SetupReport } from './setup-model.js';

const finding = (status: SetupFinding['status']): SetupFinding => ({ title: 't', status, detail: 'd', items: [] });

const report = (settings: SetupFinding[], destinationFindings: SetupFinding[] = []): SetupReport => ({
    provider: 'paddle',
    settings,
    destinations: [{ id: 'd', name: 'n', url: 'u', usesThisSecret: true, atThisHost: true, findings: destinationFindings }],
});

describe('reportSummary', () =>
{
    it('counts the problems in the settings and every destination', () =>
    {
        expect(reportSummary(report([finding('problem')], [finding('problem'), finding('ok')])))
            .toEqual({ text: '2 problems', status: 'problem' });
    });

    it('names warnings only when there is no problem', () =>
    {
        expect(reportSummary(report([finding('warning')], [finding('info')]))).toEqual({ text: '1 warning', status: 'warning' });
    });

    it('is all clear when nothing needs looking at', () =>
    {
        expect(reportSummary(report([finding('ok')], [finding('info')]))).toEqual({ text: 'All clear', status: 'ok' });
    });
});

describe('statuses', () =>
{
    it('label and colour each status the server sends', () =>
    {
        expect(statusLabel('problem')).toBe('Problem');
        expect(statusTone('problem')).toBe('danger');
        expect(statusTone('ok')).toBe('ok');
        expect(statusTone('info')).toBe('muted');
        expect(statusTone('warning')).toBe('plain');
    });
});

describe('providerName', () =>
{
    it('capitalises the provider for a heading', () =>
    {
        expect(providerName('paddle')).toBe('Paddle');
    });
});

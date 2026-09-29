// What the Setup API sends, and the words the page shows for it.

import type { Tone } from './deliveries-model.js';

export type SetupStatus = 'ok' | 'info' | 'warning' | 'problem';

export interface SetupFinding
{
    title: string;
    status: SetupStatus;
    detail: string;
    items: string[];
}

export interface SetupDestination
{
    id: string;
    name: string;
    url: string;
    /** Signs with the secret this app verifies with: where this app's deliveries come from. */
    usesThisSecret: boolean;
    /** Delivers to the host this page was opened at. */
    atThisHost: boolean;
    findings: SetupFinding[];
}

export interface SetupReport
{
    provider: string;
    settings: SetupFinding[];
    destinations: SetupDestination[];
}

export interface SetupResponse
{
    providers: SetupReport[];
}

const STATUSES: Record<SetupStatus, { label: string; tone: Tone | 'plain' }> = {
    ok: { label: 'OK', tone: 'ok' },
    info: { label: 'Info', tone: 'muted' },
    warning: { label: 'Warning', tone: 'plain' },
    problem: { label: 'Problem', tone: 'danger' },
};

export function statusLabel(status: SetupStatus): string
{
    return STATUSES[status]?.label ?? status;
}

export function statusTone(status: SetupStatus): Tone | 'plain'
{
    return STATUSES[status]?.tone ?? 'muted';
}

/** Every finding in a report, its settings' and its destinations'. */
function findingsOf(report: SetupReport): SetupFinding[]
{
    return [...report.settings, ...report.destinations.flatMap(d => d.findings)];
}

/** One line for the whole report: "2 problems", "1 warning", or "All clear". Problems outrank warnings. */
export function reportSummary(report: SetupReport): { text: string; status: SetupStatus }
{
    const findings = findingsOf(report);
    const problems = findings.filter(f => f.status === 'problem').length;
    if (problems > 0) return { text: `${problems} ${problems === 1 ? 'problem' : 'problems'}`, status: 'problem' };

    const warnings = findings.filter(f => f.status === 'warning').length;
    if (warnings > 0) return { text: `${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`, status: 'warning' };

    return { text: 'All clear', status: 'ok' };
}

/** "paddle" as a person reads it. */
export function providerName(provider: string): string
{
    return provider ? provider[0].toUpperCase() + provider.slice(1) : provider;
}

// What the Reconciliation API sends, and the words the page shows for it.

import { statusTone, type SetupFinding, type SetupStatus } from './setup-model.js';

export type ReconciliationFlagKind = 'event-never-sent' | 'delivered-not-logged' | 'rejected' | 'handler-failed';

export interface ReconciliationFlag
{
    kind: ReconciliationFlagKind;
    at: string;
    eventId: string | null;
    eventType: string | null;
    detail: string;
}

export interface ReconciliationReport
{
    provider: string;
    windowStart: string;
    windowEnd: string;
    findings: SetupFinding[];
    flags: ReconciliationFlag[];
}

export interface ReconciliationResponse
{
    providers: ReconciliationReport[];
}

const FLAG_KINDS: Record<ReconciliationFlagKind, string> = {
    'event-never-sent': 'Never sent',
    'delivered-not-logged': 'Delivered, not logged',
    'rejected': 'Rejected',
    'handler-failed': 'Handler failed',
};

export function flagLabel(kind: ReconciliationFlagKind): string
{
    return FLAG_KINDS[kind] ?? kind;
}

/** One line for the whole report: "2 mismatches", "No mismatches", or "Incomplete". Findings with a problem
 *  outrank a clean flag list. A warning means part of the window was not compared (a list was cut short),
 *  so no flags is not all clear. */
export function reconciliationSummary(report: ReconciliationReport): { text: string; status: SetupStatus }
{
    const problem = report.findings.find(f => f.status === 'problem');
    if (problem) return { text: 'Could not run', status: 'problem' };

    const incomplete = report.findings.some(f => f.status === 'warning');
    const count = report.flags.length;
    if (count > 0)
    {
        const mismatches = `${count} ${count === 1 ? 'mismatch' : 'mismatches'}`;
        return { text: incomplete ? `${mismatches}, incomplete` : mismatches, status: 'problem' };
    }

    return incomplete ? { text: 'Incomplete', status: 'warning' } : { text: 'No mismatches', status: 'ok' };
}

export { statusTone };

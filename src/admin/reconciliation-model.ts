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

/** One line for the whole report: "2 mismatches" or "No mismatches". Findings with a problem outrank a clean flag list. */
export function reconciliationSummary(report: ReconciliationReport): { text: string; status: SetupStatus }
{
    const problem = report.findings.find(f => f.status === 'problem');
    if (problem) return { text: 'Could not run', status: 'problem' };

    const count = report.flags.length;
    return count === 0
        ? { text: 'No mismatches', status: 'ok' }
        : { text: `${count} ${count === 1 ? 'mismatch' : 'mismatches'}`, status: 'problem' };
}

export { statusTone };

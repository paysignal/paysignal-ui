import { adminApi } from './admin-api.js';

export type AdminRoute =
    | { page: 'pulse' }
    | { page: 'deliveries' }
    | { page: 'reconciliation' }
    | { page: 'setup' }
    | { page: 'test-events' };

/** The path below the area's root, as a route. Anything unknown, the root itself included, is Pulse:
 *  the server answers every path below the root with this same page, so there is no dead end to send it
 *  to. */
export function parseRoute(): AdminRoute
{
    const root = adminApi.root;
    const rest = location.pathname.startsWith(root) ? location.pathname.slice(root.length) : '';
    const first = rest.replace(/^\/+/, '').split('/')[0];

    if (first === 'deliveries') return { page: 'deliveries' };
    if (first === 'reconciliation') return { page: 'reconciliation' };
    if (first === 'setup') return { page: 'setup' };
    if (first === 'test-events') return { page: 'test-events' };
    return { page: 'pulse' };
}

/** Moves to a path below the area's root, and fires popstate so the shell renders it. */
export function adminNavigate(path: string): void
{
    history.pushState({}, '', `${adminApi.root}${path}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
}

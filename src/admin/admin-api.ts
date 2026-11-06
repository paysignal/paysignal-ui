// Fetch state shared by the shell and every page: one token in memory, not one per component.

/** Sent on every call that changes something. The server refuses such a call without it: a page on another
 *  origin cannot send it without the app's CORS permission, so a forged cross-site post never carries it. */
export const ADMIN_HEADER = 'X-PaySignal-Admin';

export type JsonResult<T> =
    | { ok: true; data: T }
    | { ok: false; status: number };

class AdminApi
{
    private _root = '';
    private _tokenUrl = '';
    private _tokenField = 'accessToken';
    private _token: string | null = null;
    private _appRoot = '/';

    /** The area's root comes from the page's <base href>, which the server fills in with
     *  {path base}/{prefix}/admin/ — not from searching the address for "/admin", which a prefix could
     *  contain. The app's root is its path base, "/" without one. The token settings are AddAdmin's
     *  TokenFrom, empty when the app named none. */
    init(tokenUrl: string, tokenField: string, appRoot: string): void
    {
        this._root = new URL(document.baseURI).pathname.replace(/\/+$/, '');
        this._appRoot = appRoot || '/';
        this._tokenUrl = tokenUrl;
        this._tokenField = tokenField || 'accessToken';
    }

    /** {path base}/{prefix}/admin, with no trailing slash. */
    get root(): string
    {
        return this._root;
    }

    /** Where the app itself starts: its path base, with a trailing slash. */
    get appRoot(): string
    {
        return this._appRoot;
    }

    /** POSTs to the app's refresh URL with the page's cookies and keeps the token from the answer.
     *  True with nothing to do when the app named no URL: it signs in with cookies, which reach the
     *  API on their own, or the area needs no sign-in at all. */
    async refresh(): Promise<boolean>
    {
        if (!this._tokenUrl) return true;

        try
        {
            const res = await fetch(this._tokenUrl, { method: 'POST', credentials: 'same-origin' });
            if (!res.ok) return false;

            const body = await res.json() as Record<string, unknown>;
            const token = body[this._tokenField];
            if (typeof token !== 'string' || token === '') return false;

            this._token = token;
            return true;
        }
        catch
        {
            return false;
        }
    }

    /** A GET against the area's API. On a 401, with a refresh URL, it refreshes once and retries: an
     *  access token expiring mid-visit should not end it, only a session that no longer refreshes.
     *  A network failure reports as status 0. */
    async getJson<T>(path: string): Promise<JsonResult<T>>
    {
        return this._fetchJson(() => fetch(`${this._root}/api/${path}`, { headers: this._authHeaders() }));
    }

    /** A POST with a JSON body, the same token handling as {@link getJson}, and the admin header. */
    async postJson<T>(path: string, body: unknown): Promise<JsonResult<T>>
    {
        return this._fetchJson(() => fetch(`${this._root}/api/${path}`, {
            method: 'POST',
            headers: { ...this._authHeaders(), 'Content-Type': 'application/json', [ADMIN_HEADER]: '1' },
            body: JSON.stringify(body),
        }));
    }

    private _authHeaders(): HeadersInit
    {
        return this._token ? { Authorization: `Bearer ${this._token}` } : {};
    }

    private async _fetchJson<T>(attempt: () => Promise<Response>): Promise<JsonResult<T>>
    {
        try
        {
            let res = await attempt();
            if (res.status === 401 && this._tokenUrl && await this.refresh())
                res = await attempt();

            if (!res.ok) return { ok: false, status: res.status };
            return { ok: true, data: await res.json() as T };
        }
        catch
        {
            return { ok: false, status: 0 };
        }
    }
}

export const adminApi = new AdminApi();

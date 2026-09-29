// An explicit data-theme attribute overrides the system setting (see admin.css). Stored under this
// area's own key: the page is one origin with whatever app hosts PaySignal, and another library's
// admin area there keeps its own choice under its own key.
const STORAGE_KEY = 'paysignal-admin-theme';

export function initTheme(): void
{
    try
    {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);
    }
    catch { /* storage unavailable (private mode, blocked): the system setting applies */ }
}

export function toggleTheme(): void
{
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem(STORAGE_KEY, next); }
    catch { /* the toggle still holds for this visit */ }
}

function isDark(): boolean
{
    const explicit = document.documentElement.getAttribute('data-theme');
    if (explicit === 'dark') return true;
    if (explicit === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

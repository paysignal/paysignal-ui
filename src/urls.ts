import type { CheckoutSession } from './api.js';
import { PaySignalUiError } from './errors.js';

const PRODUCT_SLUG = /^[a-z0-9-]+$/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The transaction a checkout page was opened for. Two callers, two spellings: an app redirects
 * here with `txn_id`, while a link the provider builds from its default payment link carries its
 * own `_ptxn`. Both are accepted so the page works whichever way the buyer arrived.
 */
export function transactionIdFrom(search: string): string | undefined
{
    const params = new URLSearchParams(search);
    return params.get('txn_id') || params.get('_ptxn') || undefined;
}

/** Whether a value is safe to substitute into a URL as a product: a lowercase slug and nothing else. */
export function isProductSlug(value: string | null | undefined): value is string
{
    return typeof value === 'string' && PRODUCT_SLUG.test(value);
}

/**
 * Where the buyer goes after paying, transaction id included.
 *
 * `template` is fixed when the page is deployed, never read from the query string: a redirect
 * target supplied by the caller would make the payment page an open redirect. It must start with
 * `https://`, which also rejects a placeholder that was never replaced. It may contain
 * `{product}`, filled from `product` only when that is a slug; anything else yields no URL.
 *
 * The transaction id is appended as `_ptxn` here rather than left to the provider, which does not
 * reliably add it: a return to a bare page arrives with no query string, and the page waiting
 * there has nothing to activate.
 *
 * @returns The URL, or undefined when no trustworthy one can be built.
 */
export function buildReturnUrl(
    template: string | undefined,
    product: string | undefined,
    transactionId: string,
): string | undefined
{
    if (!template || !template.startsWith('https://')) return undefined;

    let target = template;
    if (template.includes('{product}'))
    {
        if (!isProductSlug(product)) return undefined;
        target = template.split('{product}').join(product);
    }

    try
    {
        const url = new URL(target);
        url.searchParams.set('_ptxn', transactionId);
        return url.toString();
    }
    catch
    {
        // A template that is not a URL once filled in is a deployment mistake; the caller says
        // "payment complete" rather than sending the buyer somewhere unpredictable.
        return undefined;
    }
}

/**
 * Where `<paysignal-buy>` sends the buyer once the app has created the transaction: the checkout page
 * (the element's `checkout-url`) with the transaction as `txn_id`, and the product, in its query,
 * or, when there is none, the page the provider returned.
 *
 * @throws PaySignalUiError when there is nowhere to go, or the target is not a navigable URL.
 */
export function checkoutTarget(
    session: CheckoutSession,
    checkoutPage: string | undefined,
    product: string | undefined,
    base: string,
): string
{
    if (checkoutPage)
    {
        const url = new URL(checkoutPage, base);
        url.searchParams.set('txn_id', session.transactionId);
        if (product) url.searchParams.set('product', product);
        return navigableUrl(url.toString(), base);
    }

    if (session.checkoutUrl) return navigableUrl(session.checkoutUrl, base);

    throw new PaySignalUiError('The endpoint returned no checkoutUrl, and no checkout-url attribute is set.');
}

/**
 * Resolves a URL the components are about to navigate to and refuses anything but https (or
 * http to the local machine, for development). This keeps a `javascript:` URL, or one from a
 * misconfigured endpoint, out of `location`.
 *
 * @throws PaySignalUiError when the URL is not one of those.
 */
export function navigableUrl(value: string, base: string): string
{
    let url: URL;
    try
    {
        url = new URL(value, base);
    }
    catch (cause)
    {
        throw new PaySignalUiError(`${value} is not a URL.`, { cause });
    }

    const secure = url.protocol === 'https:';
    const local = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
    if (!secure && !local)
    {
        throw new PaySignalUiError(`Refusing to navigate to a ${url.protocol} URL; only https is allowed.`);
    }

    return url.toString();
}

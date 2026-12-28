import { describe, expect, it } from 'vitest';
import { PaySignalUiError } from './errors.js';
import { buildReturnUrl, checkoutTarget, isProductSlug, navigableUrl, transactionIdFrom } from './urls.js';

const BASE = 'https://app.example.com/pricing';

describe('transactionIdFrom', () =>
{
    it('reads txn_id', () =>
    {
        expect(transactionIdFrom('?txn_id=txn_1')).toBe('txn_1');
    });

    it('reads the providers own _ptxn', () =>
    {
        expect(transactionIdFrom('?_ptxn=txn_2')).toBe('txn_2');
    });

    it('prefers txn_id when both are present', () =>
    {
        expect(transactionIdFrom('?_ptxn=txn_2&txn_id=txn_1')).toBe('txn_1');
    });

    it.each(['', '?product=lpdf', '?txn_id='])('finds nothing in %j', (search) =>
    {
        expect(transactionIdFrom(search)).toBeUndefined();
    });
});

describe('isProductSlug', () =>
{
    it.each(['lpdf', 'my-product', 'p2'])('accepts %s', (value) =>
    {
        expect(isProductSlug(value)).toBe(true);
    });

    it.each(['', 'Lpdf', 'a/b', 'a.b', '../x', 'a b', null, undefined])('rejects %j', (value) =>
    {
        expect(isProductSlug(value)).toBe(false);
    });
});

describe('buildReturnUrl', () =>
{
    it('fills the product in and appends the transaction as _ptxn', () =>
    {
        const url = buildReturnUrl('https://my.example.dev/{product}/activate', 'lpdf', 'txn_1');

        expect(url).toBe('https://my.example.dev/lpdf/activate?_ptxn=txn_1');
    });

    it('needs no product when the template has no placeholder', () =>
    {
        const url = buildReturnUrl('https://app.example.com/thanks', undefined, 'txn_1');

        expect(url).toBe('https://app.example.com/thanks?_ptxn=txn_1');
    });

    it('keeps a query string already on the template', () =>
    {
        const url = buildReturnUrl('https://app.example.com/thanks?from=checkout', undefined, 'txn_1');

        expect(url).toBe('https://app.example.com/thanks?from=checkout&_ptxn=txn_1');
    });

    it('encodes the transaction id', () =>
    {
        const url = buildReturnUrl('https://app.example.com/thanks', undefined, 'a b&c');

        expect(new URL(url!).searchParams.get('_ptxn')).toBe('a b&c');
    });

    it.each(['', 'Lpdf', '../evil', 'a/b', 'a.evil.com'])('gives no URL for the product %j', (product) =>
    {
        expect(buildReturnUrl('https://my.example.dev/{product}/activate', product, 'txn_1')).toBeUndefined();
    });

    it('gives no URL when a product is needed and none was given', () =>
    {
        expect(buildReturnUrl('https://my.example.dev/{product}/activate', undefined, 'txn_1')).toBeUndefined();
    });

    it.each([
        undefined,
        '',
        'http://my.example.dev/{product}/activate',
        '//my.example.dev/{product}/activate',
        'javascript:alert(1)',
        '__PORTAL_URL__/{product}/activate',
    ])('gives no URL for the template %j', (template) =>
    {
        expect(buildReturnUrl(template, 'lpdf', 'txn_1')).toBeUndefined();
    });

    it('gives no URL when the filled template is not a URL', () =>
    {
        expect(buildReturnUrl('https://', undefined, 'txn_1')).toBeUndefined();
    });
});

describe('checkoutTarget', () =>
{
    it('goes to the checkout page with the transaction', () =>
    {
        const target = checkoutTarget({ transactionId: 'txn_1' }, 'https://checkout.example.dev/', undefined, BASE);

        expect(target).toBe('https://checkout.example.dev/?txn_id=txn_1');
    });

    it('adds the product when there is one', () =>
    {
        const target = checkoutTarget({ transactionId: 'txn_1' }, 'https://checkout.example.dev/', 'lpdf', BASE);

        expect(new URL(target).searchParams.get('product')).toBe('lpdf');
    });

    it('resolves a relative checkout page against the current page', () =>
    {
        const target = checkoutTarget({ transactionId: 'txn_1' }, '/checkout', undefined, BASE);

        expect(target).toBe('https://app.example.com/checkout?txn_id=txn_1');
    });

    it('goes to the providers own page when there is no checkout page', () =>
    {
        const target = checkoutTarget({ transactionId: 'cs_1', checkoutUrl: 'https://pay.stripe.example/c/cs_1' }, undefined, undefined, BASE);

        expect(target).toBe('https://pay.stripe.example/c/cs_1');
    });

    it('prefers the checkout page over the providers page', () =>
    {
        const target = checkoutTarget(
            { transactionId: 'txn_1', checkoutUrl: 'https://pay.other.example/x' }, 'https://checkout.example.dev/', undefined, BASE);

        expect(target.startsWith('https://checkout.example.dev/')).toBe(true);
    });

    it('fails when there is nowhere to go', () =>
    {
        expect(() => checkoutTarget({ transactionId: 'txn_1', checkoutUrl: null }, undefined, undefined, BASE))
            .toThrow(PaySignalUiError);
    });

    it('refuses a checkout page that is not https', () =>
    {
        expect(() => checkoutTarget({ transactionId: 'txn_1' }, 'javascript:alert(1)', undefined, BASE))
            .toThrow(PaySignalUiError);
    });
});

describe('navigableUrl', () =>
{
    it('accepts https', () =>
    {
        expect(navigableUrl('https://paddle.example/portal', BASE)).toBe('https://paddle.example/portal');
    });

    it.each(['http://localhost:5173/x', 'http://127.0.0.1/x', 'http://[::1]:3000/x'])('accepts %s for development', (url) =>
    {
        expect(navigableUrl(url, BASE)).toBe(new URL(url).toString());
    });

    it.each([
        'http://paddle.example/portal',
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'file:///etc/passwd',
    ])('refuses %s', (url) =>
    {
        expect(() => navigableUrl(url, BASE)).toThrow(PaySignalUiError);
    });

    it('refuses something that is not a URL at all', () =>
    {
        expect(() => navigableUrl('https://', BASE)).toThrow(PaySignalUiError);
    });
});

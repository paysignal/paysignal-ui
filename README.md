# @paysignal/ui

Three web components for PaySignal: one starts a purchase, one opens the customer portal, and one
links to the admin area. None talks to a payment provider's API. The first two call **your app's own
endpoint**, which checks who is asking and calls `IPaySignal`.

Not published yet (`private` in `package.json`). Build it and copy `dist/browser/paysignal-ui.js`, or
depend on the ESM build in `dist/esm`. Lit is a peer dependency of the ESM build.

## `<paysignal-checkout>`

Button mode, when `plan` is set:

```html
<paysignal-checkout plan="pro" endpoint="/api/checkout" label="Go Pro"
                    checkout-url="https://checkout.example.com/" product="myapp"></paysignal-checkout>
```

On click it POSTs `{ "plan": "pro" }` (plus any fields in the `body` property) to `endpoint`, and expects
`{ "txn_id": "…", "checkout_url": "…" | null }`. It then goes to `checkout-url` with `?txn_id=` (and
`&product=`), or, with no `checkout-url`, to the returned `checkout_url`. Stripe returns its own hosted
page, so a Stripe app sets no `checkout-url`.

Page mode, when `client-token` is set and there is no `plan`. This is the checkout page for Paddle:

```html
<paysignal-checkout client-token="live_…"
                    return-url="https://your.app/{product}/activate"></paysignal-checkout>
```

It reads `txn_id` (or Paddle's `_ptxn`) from the URL, loads Paddle.js from Paddle's CDN, initialises it
with `client-token` and opens the overlay. When the payment completes it goes to `return-url` with
`?_ptxn=<transaction>` appended. If the buyer closes the overlay without paying, the page says "Checkout
closed." with a button that opens the overlay again, and goes back when there is a page to go back to.
A page opened in a new tab, or from a link in Paddle's email, has none.

With neither `plan` nor `client-token` the element renders nothing, so a framework that sets `plan`
after the first render gets its button and nothing else.

The token's prefix says the environment: Paddle starts sandbox tokens with `test_` and live ones with
`live_`. `sandbox` is optional. When it is set and disagrees with the token, the page shows "Invalid
checkout link." rather than open a checkout Paddle.js would refuse, and so does a token with neither
prefix, such as a placeholder left in at deploy. The `paysignal-error` event says which.

`return-url` is set when the page is deployed and never taken from the query string. It must start with
`https://`, and `{product}` in it is filled from `?product=` only when that is lowercase letters, digits
and hyphens. When no URL can be built the page says the payment is complete (`complete-message` sets the
words) and stops. `checkout-page/index.html` is a starting point.

| Attribute | Mode | |
|---|---|---|
| `endpoint`, `plan`, `label`, `checkout-url`, `product` | button | as above; `label` defaults to `Buy` |
| `client-token`, `sandbox`, `return-url`, `complete-message` | page | `sandbox`, optional, is `true` or `false` |

Properties: `body` (extra fields to send) and `fetcher` (a `fetch` replacement, such as AuthStack's
`authenticatedFetch`). Requests use same-origin credentials, so an endpoint on another origin gets no
cookies: give it a `fetcher` that sends what it needs. A request gives up after 20 seconds, and fails like
any other, so a hung endpoint never leaves the button disabled.

### The checkout page's Content-Security-Policy

What Paddle.js needs, besides the page's own script:

| Directive | Sandbox (`test_` token) | Live (`live_` token) |
|---|---|---|
| `script-src` | `https://cdn.paddle.com` | `https://cdn.paddle.com` |
| `style-src` | `https://sandbox-cdn.paddle.com 'unsafe-inline'` | `https://cdn.paddle.com 'unsafe-inline'` |
| `frame-src` | `https://sandbox-buy.paddle.com` | `https://buy.paddle.com` |

The sandbox column was checked with an overlay opened, closed and reopened under
`default-src 'none'`. The live hosts are the ones Paddle.js names for its live environment. The inline
styles are the overlay's own, which Paddle.js adds to the page. The page needs no `connect-src`.
Paddle also asks for the page's host to be approved in its checkout settings before a live overlay opens.

## `<paysignal-manage>`

```html
<paysignal-manage endpoint="/api/billing/portal" label="Manage billing"></paysignal-manage>
```

On click it POSTs `body` (or `{}`) to `endpoint`, expects `{ "portalUrl": "…" }`, and opens that in a new
tab. Renewal, cancellation, payment method, invoices and receipts are all the provider's portal.

The tab is opened during the click, before the request, because a tab opened after an `await` is often
blocked as a pop-up; it is pointed at the portal when your endpoint answers, and closed if it fails or
doesn't answer within 20 seconds. Same properties as the checkout button: `body` and `fetcher`.

## `<paysignal-admin-open>`

```html
<paysignal-admin-open href="/paysignal/admin" label="PaySignal Admin"></paysignal-admin-open>
```

A link to the admin area of the .NET SDK, opened in a new tab, for an app's own admin pages. Unlike the
other two it styles itself, from the text colour around it, and calls nothing. `href` defaults to
`/paysignal/admin`; set it when the app maps PaySignal under another prefix or runs under a path base,
which the element can't see.

## Events

`<paysignal-checkout>` and `<paysignal-manage>` bubble these from themselves.

| Event | When | `detail` |
|---|---|---|
| `paysignal-navigate` (checkout) | before it navigates; cancel to handle navigation yourself | `{ url, replace }` |
| `paysignal-dismissed` (checkout, page mode) | the buyer closed the overlay without paying; cancel to stop it going back | none |
| `paysignal-error` | a step failed | `{ message, error }` |

Errors are shown in a `role="alert"` paragraph. Neither the endpoint's reply nor a provider's error text
is rendered.

`error` is a `PaySignalUiError`. When your endpoint answered with an error, its `status` is that answer's
HTTP status. The element shows the same message for every failure, so to send a buyer whose session has
ended to sign in, listen for the event and look for a 401:

```js
el.addEventListener('paysignal-error', (event) =>
{
    if (event.detail.error.status === 401) location.assign('/sign-in');
});
```

A request that never reached the endpoint, or got no answer within 20 seconds, has no `status`.

## Styling

The elements render into light DOM and ship no CSS. Style the classes from your own stylesheet:
`paysignal-checkout__button`, `paysignal-checkout__status`, `paysignal-checkout__error`,
`paysignal-manage__button` and `paysignal-manage__error`. The checkout page's "Reopen checkout" button is a
`paysignal-checkout__button` too.

## Navigation is limited to https

Whatever the component is about to open (the returned `checkout_url`, `checkout-url`, `portalUrl`) must
be `https:`, or `http:` to localhost for development. Anything else is refused with an error event.

## Develop

```
npm install
npm run typecheck
npm test               # logic, in Vitest
npm run test:components # the elements, in Chromium (npx playwright install chromium, once)
npm run build          # dist/esm and dist/browser/paysignal-ui.js
```

## Contract

The two endpoints the components call, their request and response shapes, and the URL the checkout page is
opened with are specified in `spec/openapi.yaml` in `paysignal/paysignal`. `src/api.ts` mirrors the
response shapes by hand; nothing checks the two against each other yet.

## License

[MIT](LICENSE)

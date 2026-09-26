# @paysignal/ui

Two web components for PaySignal: one starts a purchase, one opens the customer
portal. Neither talks to a payment provider's API. Each calls **your app's own endpoint**, which
checks who is asking and calls `IPaySignal`.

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

Page mode, when there is no `plan`. This is the checkout page for Paddle:

```html
<paysignal-checkout client-token="…" sandbox="false"
                    return-url="https://your.app/{product}/activate"></paysignal-checkout>
```

It reads `txn_id` (or Paddle's `_ptxn`) from the URL, loads Paddle.js from Paddle's CDN, initialises it
with `client-token` and opens the overlay. When the payment completes it goes to `return-url` with
`?_ptxn=<transaction>` appended. If the buyer closes the overlay without paying, it goes back.

`return-url` is set when the page is deployed and never taken from the query string. It must start with
`https://`, and `{product}` in it is filled from `?product=` only when that is lowercase letters, digits
and hyphens. When no URL can be built the page says the payment is complete (`complete-message` sets the
words) and stops. `checkout-page/index.html` is a starting point.

| Attribute | Mode | |
|---|---|---|
| `endpoint`, `plan`, `label`, `checkout-url`, `product` | button | as above; `label` defaults to `Buy` |
| `client-token`, `sandbox`, `return-url`, `complete-message` | page | `sandbox` is `true` or `false` |

Properties: `body` (extra fields to send) and `fetcher` (a `fetch` replacement, such as AuthStack's
`authenticatedFetch`). Requests use same-origin credentials by default.

## `<paysignal-manage>`

```html
<paysignal-manage endpoint="/api/billing/portal" label="Manage billing"></paysignal-manage>
```

On click it POSTs `body` (or `{}`) to `endpoint`, expects `{ "portalUrl": "…" }`, and opens that in a new
tab. Renewal, cancellation, payment method, invoices and receipts are all the provider's portal.

The tab is opened during the click, before the request, because a tab opened after an `await` is often
blocked as a pop-up; it is pointed at the portal when your endpoint answers, and closed if it fails.

## Events

Both elements bubble these from themselves.

| Event | When | `detail` |
|---|---|---|
| `paysignal-navigate` (checkout) | before it navigates; cancel to handle navigation yourself | `{ url, replace }` |
| `paysignal-dismissed` (checkout, page mode) | the buyer closed the overlay without paying; cancel to stop it going back | none |
| `paysignal-error` | a step failed | `{ message, error }` |

Errors are shown in a `role="alert"` paragraph. Neither the endpoint's reply nor a provider's error text
is rendered.

## Styling

The elements render into light DOM and ship no CSS. Style the classes from your own stylesheet:
`paysignal-checkout__button`, `paysignal-checkout__status`, `paysignal-checkout__error`,
`paysignal-manage__button` and `paysignal-manage__error`.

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
opened with are specified in `openapi.yaml` in `paysignaldev/paysignal-spec`. `src/api.ts` mirrors the
response shapes by hand; nothing checks the two against each other yet.

## License

[MIT](LICENSE)

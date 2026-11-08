# PaySignal Web Components

The browser side of [PaySignal](https://github.com/paysignal/paysignal), a library for payment integration. Four
elements: a buy button, the checkout page, a button that opens the provider's customer portal, and a link to the
admin area. None calls the payment provider's API. The buttons post to **your app's own routes**, which check
who is asking and call the backend, [PaySignal for ASP.NET Core](https://github.com/paysignal/paysignal-dotnet).
The checkout page is the one place the provider's own script runs, on a page you host.

## Installation

```bash
npm install @paysignal/ui lit
```

`lit` is a peer dependency of the ESM build in `dist/esm`.

For a plain page, copy the bundled build, `node_modules/@paysignal/ui/dist/browser/paysignal-ui.js`, to where the
page is served from. It includes Lit. Load it once, in the page's `<head>`:

```html
<script defer src="paysignal-ui.js"></script>
```

## Buying

On a pricing page, one `<paysignal-buy>` per thing to buy:

```html
<paysignal-buy
    item="pro"
    label="Go Pro"
    endpoint="/api/checkout"
    checkout-url="https://checkout.example.com/"
    >
</paysignal-buy>
```

| Attribute | |
|---|---|
| `item` | Your app's name for what is being bought: a product, a service or a subscription. The element posts `{ "item": "pro" }` to `endpoint`, and it comes back to your backend in `Purchased.Item` |
| `endpoint` | The checkout route of your own app. It maps `item` to a price and starts the checkout, answering `{ "transactionId": "…", "checkoutUrl": "…" }` |
| `checkout-url` | The page where the buyer pays, below. The button sends them there with the transaction id |
| `label` | The button text. `Buy` by default |

## Paying

The checkout page is a static page of yours with one `<paysignal-checkout>`, given the provider's client token.
It loads the provider's script and opens its payment form, then sends the buyer on to `return-url`. It is a
separate URL so it can live on its own domain, keeping the provider's script and its Content-Security-Policy out
of your app. `checkout-page/index.html` in this repo is this page, ready to deploy.

```html
<paysignal-checkout
    client-token="live_…"
    return-url="https://your.app/activate"
    >
</paysignal-checkout>
```

| Attribute | |
|---|---|
| `client-token` | The provider's client-side token for the environment. Paddle's starts with `test_` for the sandbox and `live_` for live |
| `return-url` | Your page the buyer lands on after paying, with the transaction id appended. It must be `https://`, and is set when the page is deployed, never from the query string |

If the buyer closes the form without paying, the page says "Checkout closed." with a button to open it again.
The [UI docs](https://paysignal.dev/docs/ui/checkout/) have the Content-Security-Policy the page
needs.

## Managing

In the buyer's account settings, once they have bought:

```html
<paysignal-portal
    label="Manage billing"
    endpoint="/api/billing/portal"
    >
</paysignal-portal>
```

| Attribute | |
|---|---|
| `endpoint` | The portal route of your own app. It answers `{ "portalUrl": "…" }`, which the element opens in a new tab: the provider's customer portal, where the buyer changes the payment method, cancels, or downloads invoices |
| `label` | The button text |

## Admin

A link to the backend's [admin area](https://paysignal.dev/docs/dotnet/admin/), for your own admin
pages. It opens in a new tab and styles itself from the text colour around it.

```html
<paysignal-admin href="/paysignal/admin" label="PaySignal Admin"></paysignal-admin>
```

`href` defaults to `/paysignal/admin`. Set it when the backend maps PaySignal under another prefix or the app
runs under a path base.

## Your routes

The two routes are a few lines each with PaySignal for ASP.NET Core: see
[its README](https://github.com/paysignal/paysignal-dotnet#the-routes-the-web-components-post-to). Any backend
that answers the same shapes works. A route should refuse a request that isn't `application/json` with 415: the
elements always send that type, and a form posted from another site with the buyer's cookies can't.

The buy and portal buttons take two properties: `body`, extra fields to post, and `fetcher`, a `fetch`
replacement for an endpoint on another origin or one that needs a bearer token. They ship no CSS: style
`paysignal-buy__button`, `paysignal-buy__error`, `paysignal-portal__button` and `paysignal-portal__error` from
your own stylesheet. The [UI docs](https://paysignal.dev/docs/ui/overview/) cover the events they
fire and the rest.

## Docs

[paysignal.dev/docs](https://paysignal.dev/docs/)

---

Licensed under the MIT License. See [LICENSE](LICENSE) for full terms.

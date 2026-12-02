# Stripe Checkout — CULT SPAIN

Single source of truth for remaining setup. Scenario B: no pre-existing Checkout Session creation call was present. Both server and browser integration are implemented as an owner-only preview. Public shop ordering remains an availability request; live collection and fulfillment are not activated.

## Values to replace

Files containing sample placeholders:
- [lib/stripe-checkout.ts](lib/stripe-checkout.ts)

| Field | Current value | What to set |
|---|---|---|
| `mode` | `payment` | Correct for one-time cosmetic purchases; no subscriptions requested. |
| `line_items[0].price` | `{{PRICE_ID}}` unless `STRIPE_CHECKOUT_PRICE_ID` exists | Set `STRIPE_CHECKOUT_PRICE_ID` in Cloudflare to a real Stripe Price ID for an initial single-item preview, in the same account and mode as both keys. This is NOT the D1 product ID, EAN or a euro amount. |
| `line_items[0].quantity` | `1` | Sample preview quantity. Replace the single preview line with validated server-side order lines when connecting the real cart. Never accept arbitrary browser prices. |

The placeholder is deliberately preserved as requested, but rejected locally before any Stripe API call. Missing configuration returns a Spanish setup message, not a bogus payment.

## Configured parameters

Files:
- [lib/stripe-checkout.ts](lib/stripe-checkout.ts)
- [public/checkout.html](public/checkout.html)
- [public/checkout.js](public/checkout.js)

| Parameter | Value |
|---|---|
| `ui_mode` | `form` |
| `billing_address_collection` | `auto` |
| `phone_number_collection.enabled` | `false` |
| `automatic_tax.enabled` | `false` |
| `submit_type` | `auto` |
| `name_collection.individual.enabled` | `true` |
| `integration_identifier` | `custom_embedded_web_0001` |
| `payment_method_collection` | Omitted because `mode=payment`, per rule8 of the supplied task. Use `always` only if this integration is changed to subscriptions. |

Stripe.js is loaded directly from `https://js.stripe.com/dahlia/stripe.js`. The server SDK is Stripe Node23.2.0 with API `2026-11-18.endive` (later than the required Dahlia minimum and supported by the installed SDK). The requested `initCheckoutFormSdk`, expanded `createForm`, `loadActions`, confirm handler and appearance values are implemented.

## Setup and next steps

1. Existing Cloudflare bindings remain `STRIPE_PUBLICABLE` and secret `STRIPE_SECRETA`; do not rename or copy their values into code. `keep_vars:true` preserves dashboard variables. The browser receives only the publishable key, through an authenticated runtime JSON endpoint; no Vite build-time key is needed.
2. Set `STRIPE_CHECKOUT_PRICE_ID` for the owner-only preview. Open `/checkout.html` in the same browser session as `/admin`. Session creation is protected by existing Cloudflare Access and same-origin checks. A random visitor cannot create preview Sessions.
3. Preview flow: browser GET `/api/admin/checkout-config` → POST `/api/admin/create-checkout-session` → JSON `{client_secret}` → Stripe-hosted iframe. No redirect to `session.url` is used for form mode. Do not print or persist the client secret in URLs or logs.
4. Configure `return_url` and a proper return/status page before enabling redirect-based payment methods. The initial sample intentionally carries no extra Checkout Studio parameters. Verify the chosen payment methods' requirements against the account before first Session creation.
5. Verify using a sandbox/test Price and test keys: card `4242 4242 4242 4242`, a future expiry and any three-digit CVC. Do not use test card numbers with live keys. Payment completion has NOT been tested against Stripe yet because no real Price ID has been supplied.
6. Before connecting the public cart, replace the sample line with actual validated order lines. Reuse existing D1 `shop_orders`, `shop_order_lines`, buyer records and payment-reference fields. Persist Session identifiers against the order, add idempotency and reserve stock to prevent overselling. Do not create a separate second shop or duplicate financial ledgers.
7. Set secret `STRIPE_WEBHOOK_SECRET`, add a raw-body webhook with mandatory signature verification, and implement idempotent fulfillment. Check the amount, currency, order reference and `payment_status`, then atomically record one shop income and stock movement. Handle delayed success/failure, expiration and retries. Browser confirmation alone must never mark an order paid. No permissive unsigned webhook was added.
8. Keep online store collection disabled until order linkage, stock handling, shipping totals and signed webhook fulfillment pass end-to-end tests. The owner preview does not update stock, create an income or mark any existing order paid.
9. The chosen configuration explicitly disables automatic tax. Existing retail prices include IVA. Stripe Tax and Terminal are separate remaining work: determine tax registrations/codes and Terminal reader/location/platform before activation. Do not silently enable automatic tax against these configured field intents.
10. For real payments, verify live keys, live Prices, account activation and payment capability in Stripe; independently verify shipping/return flow. Keys having valid syntax does not prove a live-ready account.

## Project structure

- [lib/stripe-checkout.ts](lib/stripe-checkout.ts): runtime key usage, Session parameters and Stripe SDK call.
- [app/api/[...path]/route.ts](app/api/[...path]/route.ts): two small handlers inside existing authenticated API routing.
- [cloudflare-env.d.ts](cloudflare-env.d.ts): optional runtime Price binding.
- [public/checkout.html](public/checkout.html): Stripe.js and mount container.
- [public/checkout.js](public/checkout.js): configuration, client secret, form initialization and confirmation.
- [public/checkout.css](public/checkout.css): minimal page styling; requested Stripe appearance unchanged.
- [tests/stripe-checkout.test.mjs](tests/stripe-checkout.test.mjs): parameters, missing setup, secret isolation, JSON response and safe errors.

## Resources

- [Stripe key security](https://docs.stripe.com/keys-best-practices)
- [Checkout Sessions API](https://docs.stripe.com/api/checkout/sessions/create)
- [Stripe support](https://support.stripe.com)
- [Stripe MCP](https://docs.stripe.com/mcp)

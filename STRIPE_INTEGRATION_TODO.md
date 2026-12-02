# Stripe Checkout — CULT SPAIN

Single source of truth for remaining setup. Scenario B: no Checkout Session creation existed. Server and client now use the real website cart and D1 product data through `price_data`, per the owner's replacement instructions. No Stripe product catalogue, Price IDs or sample product values are needed.

## Values to replace

None. Keys are existing Cloudflare bindings `STRIPE_PUBLICABLE` and secret `STRIPE_SECRETA`. Product name, format, price in cents and quantity are calculated from the website's catalogue and cart. Currency is EUR. `STRIPE_CHECKOUT_PRICE_ID` is not used and can be omitted.

## Configured parameters

- [lib/stripe-checkout.ts](lib/stripe-checkout.ts): `mode:payment`, `ui_mode:form`, `billing_address_collection:auto`, `phone_number_collection.enabled:false`, `automatic_tax.enabled:false`, `submit_type:auto`, `name_collection.individual.enabled:true`, `integration_identifier:custom_embedded_web_0001`.
- `payment_method_collection` is omitted for one-time payment, as rule8 of the supplied task requires.
- `line_items[].price_data`: currency `eur`, product name and size from D1, `unit_amount` from the stored retail price, tax behavior inclusive. Browser-supplied names, prices and currency are ignored. Quantities are validated and duplicate product IDs aggregated.
- A same-origin `return_url` supports payment methods requiring a redirect. Returning never creates another Session or marks an order paid.
- [public/checkout.html](public/checkout.html) loads `https://js.stripe.com/dahlia/stripe.js` directly. [public/checkout.js](public/checkout.js) uses `initCheckoutFormSdk`, expanded `createForm`, `loadActions` and the supplied confirm handler/appearance unchanged.
- Server SDK Stripe Node23.2.0, API `2026-11-18.endive`, later than the required Dahlia minimum and supported by the installed SDK.

## Current verification entry point

Owner-only preview `/checkout.html`:
1. Log into `/admin` using the normal Cloudflare Access session.
2. Add existing published products to the basket on `/tienda`.
3. Open `/checkout.html` in the same browser. Only product IDs and quantities are sent; the server fetches the actual names, formats, prices and availability from D1.
4. Products without a confirmed price or stock cannot enter the preview. Only salon pickup is priced; shipping requires a confirmed delivery total.
5. The server returns JSON `{client_secret,summary}`, not a redirect to `session.url`. The secret stays out of URLs and logs. Only the publishable API key reaches the browser.

The existing protected routes are `/api/admin/checkout-config` and `/api/admin/create-checkout-session`. Existing same-origin checks and owner authentication are reused; no new authentication middleware was added. `keep_vars:true` preserves Cloudflare-managed variables. Do not hardcode keys or add production secrets to Git.

## Before enabling public online collection

- Complete Stripe account verification and confirm actual test/live mode and payment capability.
- Link Sessions to existing D1 shop orders and store their identifiers/idempotency keys. The preview currently creates no order, stock movement or income.
- Reserve stock atomically for payment and release reservations after expiration/cancellation. Availability validation alone is not an online stock reservation.
- Configure secret `STRIPE_WEBHOOK_SECRET`, implement raw-body mandatory signature verification and idempotent fulfillment. Verify payment status, order, currency and amount before atomically adding one shop income and decrementing stock. Handle delayed payments, expiration, failures and retries. Do not fulfill from a browser return or confirm event.
- Replace the return-page pending message with verified order/payment status.
- Calculate and confirm delivery pricing before allowing shipping payments.
- After these checks pass, connect the public cart to payment and remove the owner-only preview restriction. The public store intentionally remains an availability-request flow until fulfillment is implemented.
- Automatic tax remains disabled as explicitly configured in Checkout Studio. Existing retail prices already include IVA. Stripe Tax registration/tax-code setup and Terminal reader/location/platform remain separate work.

## Testing

- Automated checks cover fixed Studio fields, source-of-truth pricing, basket validation, unavailable stock, secret isolation, JSON client-secret response, safe errors and the browser SDK mount/confirm flow.
- In test mode use `4242 4242 4242 4242`, a future expiry and any3-digit CVC. Never use test cards with live keys.
- Live verification: an owner preview Session was created from one website Filler Shampoo item at25,95 EUR, and Stripe rendered its form. No payment was submitted. The browser basket was restored to empty. Rendering a form or creating a Session does not establish successful payment or fulfillment. A real end-to-end payment remains to be verified after the missing order/webhook work.

## Files and resources

- [lib/stripe-checkout.ts](lib/stripe-checkout.ts) — Session creation and authoritative D1 pricing.
- [app/api/[...path]/route.ts](app/api/[...path]/route.ts) — existing framework route handlers.
- [public/checkout.html](public/checkout.html), [public/checkout.js](public/checkout.js), [public/checkout.css](public/checkout.css) — browser form and page.
- [tests/stripe-checkout.test.mjs](tests/stripe-checkout.test.mjs) — validation and mocked Stripe SDK checks.
- [Stripe key security](https://docs.stripe.com/keys-best-practices)
- [Checkout Sessions API](https://docs.stripe.com/api/checkout/sessions/create)
- [Stripe support](https://support.stripe.com)
- [Stripe MCP](https://docs.stripe.com/mcp)

# Stripe runtime configuration

The Worker reads the existing dashboard bindings STRIPE_PUBLICABLE (publishable key) and STRIPE_SECRETA (secret key). Do not rename them or copy secret values into source control. `keep_vars: true` in cloudflare.production.json deliberately preserves dashboard-managed runtime variables during deployment. Secrets remain in Cloudflare.

The protected salon finance screen can verify the pair through GET /v1/account. It determines live/test mode from the actual bindings, never from screenshots. Only connection flags, country and account readiness are returned. The secret is never returned or logged. This check creates no payment.

Online collection remains disabled until Checkout session creation, verified webhook fulfillment, stock reservation, Tax registration settings and delivery pricing are implemented and tested. STRIPE_WEBHOOK_SECRET is the intended signing-secret binding. Terminal additionally needs a reader/location and a chosen deployment platform; no reader is currently connected. Existing cash bookkeeping remains available.

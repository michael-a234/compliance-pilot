# Stripe sandbox billing

Billing uses Stripe-hosted Checkout and the Customer Portal. A workspace owner can start one subscription using the workspace’s saved Stripe Customer. Checkout retries reuse a reservation and an idempotency key. Billing status comes from verified webhooks and Stripe’s current subscription state. Sandbox billing leaves workspace feature access available.

Workspace owners can open the test Customer Portal from Settings & Billing and sign in with their Stripe customer email. The saved portal configuration is `bpc_1UcwHF0v16nbgCLL4gjmieOM`. The direct login link works independently of the app’s Checkout configuration. The customer-specific **Manage billing** action uses this same configuration after a Stripe customer is linked to the workspace.

## Stripe Dashboard

1. Open your Stripe sandbox. Create a product called **Compliance Pilot by Avero** and add one recurring price. Set the currency, amount, and interval, then copy its Price ID.
2. Configure the sandbox Customer Portal. Enable payment method updates, invoice history, and subscription cancellation. Leave plan switching disabled for the single-price MVP.
3. Add a sandbox webhook destination using snapshot events. Set the destination URL to `https://compliancepilot.averosafety.com/api/stripe/webhook` once the app is deployed. Subscribe to `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, and `invoice.payment_failed`. Copy that destination’s signing secret.
4. Obtain a sandbox API secret key. If using a restricted key, allow the Customer, Checkout Session, and Customer Portal Session operations used by the app and read access for Subscriptions. Store the key and the webhook signing secret as Worker runtime secrets.

## Runtime configuration

| Variable | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe sandbox API key with the `sk_test_` or `rk_test_` prefix |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for this exact endpoint |
| `STRIPE_PRICE_ID` | Sandbox recurring `price_` ID |
| `APP_URL` | App origin used for Checkout and Portal redirects |
| `SUPABASE_URL` and `SUPABASE_SECRET_KEY` | Existing service-side Supabase configuration |

Apply `20261116000200_workspace_billing.sql` before deploying. For local testing, put sandbox values in `.env.local` and run Stripe CLI with `stripe listen --forward-to localhost:3000/api/stripe/webhook`. Use the signing secret printed by that local listener. Use the dashboard endpoint’s own secret in Cloudflare.

On **Settings & Billing**, sign in as a workspace owner and start the test subscription. Confirm repeat requests reuse Checkout, complete a sandbox card payment, and verify the status updates. Open the Customer Portal, confirm invoice and payment-method access, and test cancellation. Verify a non-owner lacks billing controls, and review Stripe’s delivery status for successful webhook responses.

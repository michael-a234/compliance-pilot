import { billingConfig, currentStripeSubscription } from "@/lib/billing/stripe";
import { billingStore } from "@/lib/billing/store";
import { verifyStripeSignature } from "@/lib/billing/webhook-signature";

const supported = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
]);
const maxBytes = 256 * 1024;

export async function POST(request: Request) {
  const config = billingConfig();
  const store = billingStore();
  if (!config || !store) return new Response(null, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature || !request.body) return new Response(null, { status: 400 });
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      chunks.push(value);
    }
  } catch {
    return new Response(null, { status: 400 });
  } finally {
    reader.releaseLock();
  }
  const raw = Buffer.concat(chunks);
  if (!verifyStripeSignature(raw, signature, config.webhookSecret)) return new Response(null, { status: 400 });

  let event;
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (event?.livemode !== false || typeof event.type !== "string") return new Response(null, { status: 400 });
  if (!supported.has(event.type)) return new Response(null, { status: 204 });
  const customer: unknown = event.data?.object?.customer;
  if (typeof customer !== "string" || !/^cus_[A-Za-z0-9]+$/.test(customer)) return new Response(null, { status: 204 });

  try {
    const row = await store.from("subscriptions").select("organization_id,updated_at")
      .eq("stripe_customer_id", customer).maybeSingle();
    if (row.error) throw new Error("Billing record unavailable.");
    if (!row.data) return new Response(null, { status: 204 });
    // Read Stripe's current state so delayed, retried, and out-of-order events converge.
    const { latest } = await currentStripeSubscription(config, customer);
    if (!latest) return new Response(null, { status: 204 });
    const planMatches = latest.items.data.length === 1 && latest.items.data[0].price.id === config.price;
    const saved = await store.from("subscriptions").update({
      stripe_subscription_id: latest.id,
      plan: planMatches ? "mvp_test" : "unrecognized",
      status: latest.status,
      current_period_end: latest.current_period_end ? new Date(latest.current_period_end * 1000).toISOString() : null,
    }).eq("organization_id", row.data.organization_id).eq("stripe_customer_id", customer)
      .eq("updated_at", row.data.updated_at).select("organization_id").maybeSingle();
    if (saved.error || !saved.data) throw new Error("Billing record changed or could not be written.");
    return new Response(null, { status: 204 });
  } catch {
    // Stripe retries transient errors, including a concurrent update to the workspace row.
    return new Response(null, { status: 503 });
  }
}

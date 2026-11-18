"use server";

import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/workspace";
import { billingConfig, currentStripeSubscription, stripeRequest } from "@/lib/billing/stripe";
import { billingStore } from "@/lib/billing/store";
import { sandboxPortalConfiguration } from "@/lib/billing/portal";

const checkoutLifetime = 3600;

function stripeRedirectUrl(value: string, host: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.host !== host || url.username || url.password) throw new Error("Invalid Stripe URL.");
  return url.href;
}

async function ownerBilling() {
  const { client, organization, role } = await requireWorkspace();
  const config = billingConfig();
  const store = billingStore();
  if (role !== "owner" || !config || !store) return null;
  const schema = await client.from("subscriptions").select("checkout_started_at").limit(0);
  return schema.error ? null : { organization, config, store };
}

export async function openCheckout() {
  const billing = await ownerBilling();
  if (!billing) return "Test billing is unavailable, or you do not own this workspace.";
  const { organization, config, store } = billing;
  let url: string;
  let stage = "subscription_record";
  try {
    const initial = await store.from("subscriptions").upsert({ organization_id: organization.id }, {
      onConflict: "organization_id", ignoreDuplicates: true,
    });
    if (initial.error) throw new Error("Could not initialize billing.");
    const row = await store.from("subscriptions").select("stripe_customer_id,checkout_started_at")
      .eq("organization_id", organization.id).single();
    if (row.error) throw new Error("Could not load billing.");
    let customer = row.data.stripe_customer_id as string | null;
    if (!customer) {
      stage = "customer_create";
      const created = await stripeRequest<{ id: string }>(config, "customers", {
        "metadata[organization_id]": organization.id,
      }, `avero-test-customer-${organization.id}`);
      stage = "customer_save";
      const saved = await store.from("subscriptions").update({ stripe_customer_id: created.id })
        .eq("organization_id", organization.id).is("stripe_customer_id", null).select("stripe_customer_id").maybeSingle();
      if (saved.error) throw new Error("Could not save billing customer.");
      if (!saved.data) return "Billing setup is already in progress. Try again in a moment.";
      customer = created.id;
    }
    stage = "subscription_read";
    if ((await currentStripeSubscription(config, customer)).open) return "This workspace already has a subscription. Use Manage billing.";
    stage = "checkout_list";
    const openQuery = new URLSearchParams({ customer, status: "open", limit: "2" });
    const sessions = await stripeRequest<{ data: { url: string; mode: string }[]; has_more: boolean }>(config, `checkout/sessions?${openQuery}`);
    if (sessions.has_more || sessions.data.length > 1 || (sessions.data[0] && sessions.data[0].mode !== "subscription")) {
      return "Existing Checkout sessions require review in Stripe.";
    }
    if (sessions.data[0]?.mode === "subscription") {
      url = stripeRedirectUrl(sessions.data[0].url, "checkout.stripe.com");
    } else {
      stage = "checkout_reserve";
      const started = row.data.checkout_started_at as string | null;
      const now = Math.floor(Date.now() / 1000);
      let expires = started ? Math.floor(Date.parse(started) / 1000) + checkoutLifetime : 0;
      if (expires <= now) {
        const next = new Date(now * 1000).toISOString();
        const change = store.from("subscriptions").update({ checkout_started_at: next }).eq("organization_id", organization.id);
        const reserved = await (started ? change.eq("checkout_started_at", started) : change.is("checkout_started_at", null))
          .select("checkout_started_at").maybeSingle();
        if (reserved.error) throw new Error("Checkout reservation failed.");
        if (!reserved.data) return "Checkout is already being prepared. Try again in a moment.";
        expires = now + checkoutLifetime;
      }
      if (expires - now < 1860) return "A previous Checkout attempt is still reserved. Try again after it expires.";
      if ((await currentStripeSubscription(config, customer)).open) return "This workspace already has a subscription. Use Manage billing.";
      stage = "checkout_create";
      const session = await stripeRequest<{ url: string }>(config, "checkout/sessions", {
        mode: "subscription", customer, "payment_method_types[0]": "card", expires_at: String(expires),
        "line_items[0][price]": config.price, "line_items[0][quantity]": "1",
        client_reference_id: organization.id,
        "subscription_data[metadata][organization_id]": organization.id,
        success_url: `${config.returnUrl}?billing=returned`, cancel_url: config.returnUrl,
      }, `avero-test-checkout-${organization.id}-${expires}`);
      url = stripeRedirectUrl(session.url, "checkout.stripe.com");
    }
  } catch {
    console.error(JSON.stringify({ event: "checkout_failed", stage }));
    return `Could not open Stripe Checkout (${stage}). Check the sandbox configuration and try again.`;
  }
  redirect(url);
}

export async function openPortal() {
  const billing = await ownerBilling();
  if (!billing) return "Test billing is unavailable, or you do not own this workspace.";
  const { organization, config, store } = billing;
  let url: string;
  try {
    const row = await store.from("subscriptions").select("stripe_customer_id").eq("organization_id", organization.id).maybeSingle();
    if (!row.data?.stripe_customer_id) return "Start Checkout before opening the billing portal.";
    const portal = await stripeRequest<{ url: string }>(config, "billing_portal/sessions", {
      customer: row.data.stripe_customer_id, return_url: config.returnUrl, configuration: sandboxPortalConfiguration,
    });
    url = stripeRedirectUrl(portal.url, "billing.stripe.com");
  } catch {
    return "Could not open the Stripe portal. Check its sandbox settings and try again.";
  }
  redirect(url);
}

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { billingConfig, stripeRequest } from "../src/lib/billing/stripe";
import { POST } from "../src/app/api/stripe/webhook/route";

const fetchOriginal = globalThis.fetch;
const key = "sk_test_fixture";
const secret = "whsec_fixture";
const config = { key, webhookSecret: secret, price: "price_fixture", returnUrl: "https://example.com/settings" };

function configure() {
  process.env.STRIPE_SECRET_KEY = key;
  process.env.STRIPE_WEBHOOK_SECRET = secret;
  process.env.STRIPE_PRICE_ID = config.price;
  process.env.APP_URL = "https://example.com";
  process.env.SUPABASE_URL = "https://fixture.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "fixture-server-key";
}

function webhook(overrides: Record<string, unknown> = {}) {
  const body = JSON.stringify({ livemode: false, type: "customer.subscription.updated",
    data: { object: { customer: "cus_fixture" } }, ...overrides });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret).update(timestamp + "." + body).digest("hex");
  return new Request("https://example.com/api/stripe/webhook", {
    method: "POST", body, headers: { "stripe-signature": `t=${timestamp},v1=${signature}` },
  });
}

test("Stripe requests use Workers-compatible manual redirects and refuse to forward credentials", async () => {
  let requests = 0;
  globalThis.fetch = async (_url, init) => {
    requests++;
    assert.equal(init?.redirect, "manual");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer " + key);
    return new Response(null, { status: 302, headers: { Location: "https://example.com/foreign" } });
  };
  try {
    await assert.rejects(stripeRequest(config, "customers", {}), /unexpected redirect/);
    assert.equal(requests, 1);
  } finally { globalThis.fetch = fetchOriginal; }
});

test("billing refuses a live Stripe key", () => {
  configure();
  process.env.STRIPE_SECRET_KEY = "sk_live_fixture";
  assert.equal(billingConfig(), null);
  configure();
});

test("webhooks reject unsigned, forged and live events before database or Stripe calls", async () => {
  configure();
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw new Error("Unexpected request"); };
  try {
    assert.equal((await POST(new Request("https://example.com", { method: "POST", body: "{}" }))).status, 400);
    const forged = webhook();
    forged.headers.set("stripe-signature", "t=0,v1=" + "0".repeat(64));
    assert.equal((await POST(forged)).status, 400);
    assert.equal((await POST(webhook({ livemode: true }))).status, 400);
    assert.equal(requests, 0);
  } finally { globalThis.fetch = fetchOriginal; }
});

test("signed duplicate and delayed webhooks converge on current Stripe state", async () => {
  configure();
  const writes: Record<string, unknown>[] = [];
  globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === "api.stripe.com") {
      assert.equal(request.redirect, "manual");
      return Response.json({ has_more: false, data: [{
        id: "sub_fixture", status: "active", current_period_end: 1900000000,
        items: { data: [{ price: { id: "price_fixture" } }] },
      }] });
    }
    assert.equal(url.hostname, "fixture.supabase.co");
    if (request.method === "PATCH") {
      writes.push(await request.json());
      return Response.json({ organization_id: "fixture-org" });
    }
    return Response.json({ organization_id: "fixture-org", updated_at: "2026-11-17T00:00:00Z" });
  };
  try {
    assert.equal((await POST(webhook())).status, 204);
    assert.equal((await POST(webhook({ type: "customer.subscription.deleted" }))).status, 204);
    assert.equal(writes.length, 2);
    assert.equal(writes[0].status, "active");
    assert.deepEqual(writes[0], writes[1]);
  } finally { globalThis.fetch = fetchOriginal; }
});

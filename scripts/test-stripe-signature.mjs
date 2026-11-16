import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { verifyStripeSignature } from "../src/lib/billing/webhook-signature.ts";

const secret = "whsec_fixture";
const now = 1_800_000_000_000;
const body = Buffer.from('{"livemode":false,"type":"invoice.paid"}');

function signature(timestamp, bytes = body) {
  const digest = createHmac("sha256", secret).update(timestamp + ".").update(bytes).digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

test("accepts the signed raw body and any matching v1 digest during key rotation", () => {
  const header = signature(now / 1000);
  assert.equal(verifyStripeSignature(body, header + ",v1=" + "0".repeat(64), secret, now), true);
});

test("rejects altered payloads, wrong keys, stale and future timestamps, and ambiguous headers", () => {
  const header = signature(now / 1000);
  assert.equal(verifyStripeSignature(Buffer.concat([body, Buffer.from(" ")]), header, secret, now), false);
  assert.equal(verifyStripeSignature(body, header, "whsec_wrong", now), false);
  assert.equal(verifyStripeSignature(body, signature(now / 1000 - 301), secret, now), false);
  assert.equal(verifyStripeSignature(body, signature(now / 1000 + 301), secret, now), false);
  assert.equal(verifyStripeSignature(body, header + ",t=" + now / 1000, secret, now), false);
  assert.equal(verifyStripeSignature(body, header.replace("v1", "v0"), secret, now), false);
});

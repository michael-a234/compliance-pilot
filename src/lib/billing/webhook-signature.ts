import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyStripeSignature(raw: Buffer, header: string, secret: string, now = Date.now()) {
  const fields = header.split(",").map((field) => field.trim().split("="));
  const timestamps = fields.filter(([name]) => name === "t");
  const timestamp = timestamps[0]?.[1];
  if (timestamps.length !== 1 || !timestamp || !/^\d{1,12}$/.test(timestamp)
    || Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false;

  const expected = createHmac("sha256", secret).update(timestamp + ".").update(raw).digest();
  return fields.some(([name, value]) => name === "v1" && /^[a-f0-9]{64}$/.test(value ?? "")
    && timingSafeEqual(expected, Buffer.from(value, "hex")));
}

import "server-only";

const apiVersion = "2024-06-20";

export function billingConfig() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const price = process.env.STRIPE_PRICE_ID?.trim();
  if (!key || !/^(sk|rk)_test_/.test(key) || !webhookSecret?.startsWith("whsec_") || !price?.startsWith("price_")) return null;
  try {
    const origin = new URL(process.env.APP_URL ?? "http://localhost:3000");
    if (origin.protocol !== "https:" && !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname))) return null;
    return { key, webhookSecret, price, returnUrl: new URL("/settings", origin).href };
  } catch {
    return null;
  }
}

export async function stripeRequest<T>(
  config: NonNullable<ReturnType<typeof billingConfig>>,
  path: string,
  form?: Record<string, string>,
  idempotencyKey?: string,
): Promise<T> {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${config.key}`,
      "Stripe-Version": apiVersion,
      ...(form && { "Content-Type": "application/x-www-form-urlencoded" }),
      ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
    },
    body: form && new URLSearchParams(form),
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
    redirect: "manual",
  });
  if (response.status >= 300 && response.status < 400) throw new Error("Stripe returned an unexpected redirect.");
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: { code?: string; param?: string } } | null;
    const safeToken = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9_.\[\]]{1,80}$/.test(value) ? value : undefined;
    console.error(JSON.stringify({ event: "stripe_request_failed", status: response.status,
      code: safeToken(result?.error?.code), parameter: safeToken(result?.error?.param) }));
    throw new Error(`Stripe request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export type StripeSubscription = {
  id: string;
  status: string;
  current_period_end: number | null;
  items: { data: { price: { id: string } }[] };
};

export async function currentStripeSubscription(config: NonNullable<ReturnType<typeof billingConfig>>, customer: string) {
  const query = new URLSearchParams({ customer, status: "all", limit: "100" });
  const result = await stripeRequest<{ data: StripeSubscription[]; has_more: boolean }>(config, `subscriptions?${query}`);
  const open = result.data.filter(({ status }) => status !== "canceled" && status !== "incomplete_expired");
  if (open.length > 1 || result.has_more) throw new Error("Stripe subscription history requires review.");
  return { open: open[0], latest: open[0] ?? result.data[0] };
}

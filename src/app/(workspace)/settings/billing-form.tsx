"use client";

import { useActionState } from "react";
import { openCheckout, openPortal } from "./billing-actions";

export function BillingForm({ portal }: { portal: boolean }) {
  const [message, action, pending] = useActionState(portal ? openPortal : openCheckout, "");
  return <form action={action} className="stack">
    <button className="button" disabled={pending}>{pending ? "Opening Stripe…" : portal ? "Manage billing" : "Start test subscription"}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}

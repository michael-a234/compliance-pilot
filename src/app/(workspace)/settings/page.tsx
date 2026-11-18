import { Card, CardHeader } from "@/components/ui/card";
import { requireWorkspace } from "@/lib/workspace";
import { billingConfig } from "@/lib/billing/stripe";
import { BillingForm } from "./billing-form";
import { sandboxPortalLogin } from "@/lib/billing/portal";

export const metadata = { title: "Settings & Billing" };

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const { client, organization, role, user } = await requireWorkspace();
  const { billing } = await searchParams;
  const { data, error } = await client.from("subscriptions")
    .select("stripe_customer_id,stripe_subscription_id,plan,status,current_period_end")
    .eq("organization_id", organization.id).maybeSingle();
  if (error) throw new Error("Unable to load workspace billing.");
  const configured = !!billingConfig() && !!process.env.SUPABASE_SECRET_KEY;
  const schema = configured ? await client.from("subscriptions").select("checkout_started_at").limit(0) : null;
  const enabled = configured && schema?.error === null;
  const subscribed = data?.stripe_subscription_id && !["canceled", "incomplete_expired"].includes(data.status);
  return <div className="stack">
    <div className="page-intro"><h1>Settings &amp; Billing</h1></div>
    <Card><CardHeader><h2>Account</h2></CardHeader><p className="card-body">{user.email}</p></Card>
    <Card><CardHeader><h2>Workspace subscription</h2><p>Stripe test mode · {organization.name}</p></CardHeader>
      <div className="stack card-body">
        <p>Status · {data?.status.replaceAll("_", " ") ?? "No subscription"}</p>
        {data?.current_period_end && <p>Current period ends <time dateTime={data.current_period_end}>
          {new Date(data.current_period_end).toISOString().slice(0, 10)} UTC
        </time></p>}
        {billing === "returned" && <p role="status">Stripe confirms the status by webhook. Refresh shortly to check for an update.</p>}
        {!enabled && <p className="status-note">Stripe sandbox setup required. You can continue using the workspace.</p>}
        {role !== "owner" && <p>The workspace owner manages billing.</p>}
        {role === "owner" && <div className="stack">
          <a className="button" href={sandboxPortalLogin} target="_blank" rel="noopener noreferrer">Open test Customer Portal</a>
          <p>Sign in to Stripe using the email associated with your test billing customer.</p>
        </div>}
        {role === "owner" && enabled && <div className="organization-links">
          {!subscribed && <BillingForm portal={false} />}
          {data?.stripe_customer_id && <BillingForm portal />}
        </div>}
      </div>
    </Card>
  </div>;
}

import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseClient } from "@/lib/supabase/server";

type Membership = {
  role: string;
  organization: { id: string; name: string } | null;
};

export const workspaceSession = cache(async () => {
  const client = await createSupabaseClient(true);
  if (!client) return null;
  const { data, error } = await client.auth.getUser();
  if (error && (error.name === "AuthRetryableFetchError" || (error.status ?? 0) >= 500)) {
    throw new Error("Unable to check your account session.");
  }
  if (!data.user) return null;
  const result = await client.from("organization_members")
    .select("role, organization:organizations(id, name)")
    .eq("user_id", data.user.id).order("created_at").order("organization_id").returns<Membership[]>();
  if (result.error) throw new Error("Unable to load your organization membership.");
  return { client, user: data.user, memberships: result.data ?? [] };
});

export async function requireWorkspace() {
  const session = await workspaceSession();
  if (!session) redirect("/sign-in");
  const membership = session.memberships.find(({ organization }) => organization);
  if (!membership?.organization) redirect("/onboarding");
  return { ...session, organization: membership.organization, role: membership.role };
}

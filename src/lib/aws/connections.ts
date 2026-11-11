import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/assessments/types";

export class IntegrationError extends Error {}

export type AwsConnection = {
  role_arn: string;
  account_id: string;
  status: "connected" | "failed";
  revision: string;
  last_success_at: string;
};

export function awsConnectionStore() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function awsAdminAccess(readOnly: boolean) {
  const client = await createSupabaseClient(readOnly);
  if (!client) return null;
  const { data, error } = await client.auth.getUser();
  if (error && (error.name === "AuthRetryableFetchError" || (error.status ?? 0) >= 500)) {
    throw new IntegrationError("Unable to check your session. Try again.");
  }
  if (!data.user) return null;
  const result = await client.from("organization_members")
    .select("organization:organizations(id, name)")
    .eq("user_id", data.user.id).in("role", ["owner", "admin"])
    .returns<{ organization: { id: string; name: string } | null }[]>();
  if (result.error) throw new IntegrationError("Unable to check your organization access. Try again.");
  const organizations = (result.data ?? []).flatMap(({ organization }) => organization ? [organization] : [])
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { userId: data.user.id, organizations };
}

export async function readAwsConnection(store: NonNullable<ReturnType<typeof awsConnectionStore>>, actor: string, organizationId: string) {
  const result = await store.rpc("read_aws_connection", { p_actor: actor, p_organization: organizationId }).returns<AwsConnection[]>().maybeSingle();
  if (result.error) throw new IntegrationError(
    ["PGRST202", "PGRST205", "42P01"].includes(result.error.code)
      ? "AWS connection storage is pending the database migration."
      : "Unable to load AWS connection settings. Try again.",
  );
  return result.data;
}

export async function requireAwsAdmin(organizationId: string) {
  if (!isUuid(organizationId)) throw new IntegrationError("Choose an available organization.");
  const access = await awsAdminAccess(false);
  if (!access?.organizations.some(({ id }) => id === organizationId)) {
    throw new IntegrationError("An organization owner or administrator must manage the AWS connection.");
  }
  return access.userId;
}

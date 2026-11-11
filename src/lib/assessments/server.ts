import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { starterCodes, type AutomatedScan, type Control } from "./types";

export async function loadSecurityControls(client: SupabaseClient) {
  const result = await client.from("controls").select("id, code, criterion, title, description, frameworks!inner(code)")
    .eq("frameworks.code", "SOC2-SECURITY").in("code", starterCodes).order("code").returns<Control[]>();
  if (result.error || result.data.length !== starterCodes.length) throw new Error("The SOC 2 starter catalog is unavailable.");
  return result.data;
}

export async function loadLatestScan(client: SupabaseClient, organizationId: string) {
  const result = await client.from("automated_assessment_scans").select("assessment_id, completed_at, results")
    .eq("organization_id", organizationId).order("completed_at", { ascending: false })
    .order("assessment_id", { ascending: false }).limit(1).returns<AutomatedScan[]>().maybeSingle();
  if (result.error && ["PGRST205", "42P01"].includes(result.error.code)) return { scan: null, available: false };
  if (result.error) throw new Error("Unable to load automated assessment results.");
  return { scan: result.data, available: true };
}

export async function loadAssessmentAwsStatus(client: SupabaseClient, organizationId: string) {
  const result = await client.rpc("assessment_aws_status", { p_organization: organizationId });
  if (result.error?.code === "PGRST202") return "unavailable";
  if (result.error) throw new Error("Unable to load AWS connection status.");
  return result.data as "connected" | "failed" | "not_connected" | null;
}

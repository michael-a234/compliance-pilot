import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadLatestScan } from "@/lib/assessments/server";
import type { ReadinessReport } from "./model";

// Use the user's RLS-enforced client and an explicit tenant filter on every query.
async function records<T>(client: SupabaseClient, organization: string, table: string, columns: string) {
  const rows: T[] = [];
  for (let offset = 0; offset <= 5000; offset += 250) {
    const result = await client.from(table).select(columns).eq("organization_id", organization)
      .order("id").range(offset, offset + 249);
    if (result.error) throw new Error("Unable to load saved report data. Try again.");
    if (rows.length + result.data.length > 5000) throw new Error("This workspace exceeds the report size limit. Contact support.");
    rows.push(...result.data as unknown as T[]);
    if (result.data.length < 250) return rows;
  }
  throw new Error("Unable to load a complete report.");
}

export async function loadReadinessReport(client: SupabaseClient, organization: { id: string; name: string }): Promise<ReadinessReport> {
  const [automated, policies, risks, vendors, vendorItems] = await Promise.all([
    loadLatestScan(client, organization.id),
    records<ReadinessReport["policies"][number]>(client, organization.id, "policies", "id,title,version,status,updated_at"),
    records<ReadinessReport["risks"][number]>(client, organization.id, "risk_checklist_runs", "id,template_id,title,items,updated_at"),
    records<ReadinessReport["vendors"][number]>(client, organization.id, "vendors", "id,name,service"),
    records<ReadinessReport["vendorItems"][number]>(client, organization.id, "vendor_checklist_items", "id,vendor_id,label,kind,required,details,due_on,expires_on,file_name"),
  ]);
  if (!automated.available) throw new Error("Saved AWS assessment data is unavailable. Try again after setup is complete.");
  policies.sort((a, b) => a.title.localeCompare(b.title) || b.version - a.version);
  risks.sort((a, b) => b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id));
  vendors.sort((a, b) => a.name.localeCompare(b.name));
  vendorItems.sort((a, b) => a.label.localeCompare(b.label));
  return { company: organization.name, generatedAt: new Date().toISOString(), scan: automated.scan, policies, risks, vendors, vendorItems };
}

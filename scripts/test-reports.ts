import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readinessDocument } from "../src/lib/reports/document";
import { loadReadinessReport } from "../src/lib/reports/server";
import type { ReadinessReport } from "../src/lib/reports/model";
import { evaluateS3Evidence, type S3Evidence } from "../src/lib/aws/s3-evidence";

const timestamp = "2026-11-17T12:00:00.000Z";
const fixture = (): ReadinessReport => ({ company: "Fixture <Company>", generatedAt: timestamp, scan: null, policies: [], risks: [], vendors: [], vendorItems: [] });
const flags = { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true };
const evidence: S3Evidence = {
  schemaVersion: 1, scanId: "fixture-scan", organizationId: "fixture-org", awsAccountId: "123456789012", collectedAt: timestamp,
  source: { provider: "aws", service: "s3", collector: "avero-aws-broker", operation: "s3_public_access_v1", verifiedCustomerRoleArn: "EXCLUDED_PRIVATE_ROLE_METADATA" },
  inventory: { state: "complete", pagesRead: 1, bucketsDiscovered: 1, reason: null },
  account: { api: "s3control:GetPublicAccessBlock", state: "missing", observedAt: timestamp, flags: null, error: { code: "no_configuration", httpStatus: 404 } },
  buckets: [{ name: "fixture-bucket", region: "us-east-2", regionSource: "s3:ListBuckets", publicAccessBlock: { api: "s3:GetPublicAccessBlock", state: "observed", observedAt: timestamp, flags, error: null } }],
};

test("empty report uses real empty states, escaped company, and no invented compliance score", () => {
  const html = readinessDocument(fixture());
  assert.ok(html.includes("Fixture &lt;Company&gt;"));
  for (const text of ["No automated assessment has been saved", "No policies saved", "No risk checklist runs saved", "No vendors saved", "not a SOC 2 audit", "Scope and limitations", "@media print"]) assert.ok(html.includes(text), text);
  assert.equal((html.match(/<td>Not checked<\/td>/g) ?? []).length, 5);
  assert.doesNotMatch(html, /75%|Northstar Labs|Maya Chen/);
});

test("saved AWS report separates account gap and protected bucket settings and preserves provenance", () => {
  const report = fixture();
  report.scan = { assessment_id: "fixture-assessment", completed_at: timestamp, results: { s3_public_access: evaluateS3Evidence(evidence) } };
  const html = readinessDocument(report);
  for (const text of ["Configuration gap", "Protected settings", "no_configuration", "fixture-bucket", "123456789012", "s3_public_access_v1", "CC6.1", "fixture-assessment", "Rule version: 1"]) assert.ok(html.includes(text), text);
  for (const flag of Object.keys(flags)) assert.ok(html.includes(flag));
  assert.doesNotMatch(html, /EXCLUDED_PRIVATE_ROLE_METADATA/);
  const partial = structuredClone(evidence); partial.inventory.state = "partial"; partial.inventory.reason = "limit_reached";
  partial.account = { api: "s3control:GetPublicAccessBlock", state: "unknown", observedAt: timestamp, flags: null, error: { code: "access_denied", httpStatus: 403 } };
  report.scan.results.s3_public_access = evaluateS3Evidence(partial);
  const incomplete = readinessDocument(report);
  assert.ok(incomplete.includes("Unknown evidence")); assert.ok(incomplete.includes("limit_reached"));
  assert.ok(incomplete.includes("Unable to verify")); assert.ok(incomplete.includes("0 passed"));
});

test("report preserves policy approval, risk mitigation, history and vendor deadlines without private URLs", () => {
  const report = fixture();
  report.policies = [{ id: "p2", title: "<script>alert(1)</script>", version: 2, status: "draft", updated_at: timestamp }, { id: "p1", title: "<script>alert(1)</script>", version: 1, status: "approved", updated_at: timestamp }];
  const items = [{ question: "Review roles?", review: { likelihood: 2, impact: 3, mitigation: "Reduce privileges", owner: "Security owner", dueDate: "2026-12-01", status: "in_progress" as const } }, { question: "Logs?", review: null }];
  report.risks = [{ id: "r2", template_id: "t1", title: "Risk review", items, updated_at: timestamp }, { id: "r1", template_id: "t1", title: "Risk review", items: [{ question: "Backups?", review: null, noRisk: true }], updated_at: timestamp }];
  report.vendors = [{ id: "v1", name: "Fixture vendor", service: "Hosting" }];
  report.vendorItems = [{ id: "i1", vendor_id: "v1", label: "SOC 2 report", kind: "document", required: true, details: "", file_name: "report.pdf", due_on: "2026-10-01", expires_on: "2026-11-01" }];
  const html = readinessDocument(report);
  for (const text of ["Draft — pending approval", "Earlier version", "Approved", "6/9 · High", "Reduce privileges", "Security owner", "2026-12-01", "Historical saved run", "Unreviewed", "No risk identified", "Expired", "report.pdf", "2026-11-01"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /<script>|storage_path|token=/);
});

test("report loader filters every query by organization and paginates instead of truncating", async () => {
  let pages = 0;
  const client = { from(table: string) {
    const query = { select() { return query; }, eq(field: string, org: string) { assert.equal(field, "organization_id"); assert.equal(org, "tenant-a"); return query; }, order() { return query; }, limit() { return query; }, returns() { return query; },
      async maybeSingle() { return { data: null, error: null }; },
      async range(start: number) { if (table !== "policies") return { data: [], error: null }; pages++; return { data: Array.from({ length: start === 0 ? 250 : 1 }, (_, i) => ({ id: String(start + i), title: "Policy " + i, version: 1, status: "draft", updated_at: timestamp })), error: null }; },
    }; return query;
  } } as unknown as SupabaseClient;
  const report = await loadReadinessReport(client, { id: "tenant-a", name: "Tenant A" });
  assert.equal(report.policies.length, 251); assert.equal(pages, 2);
});

test("report loader fails closed if any source cannot be read", async () => {
  const client = { from() { const query = { select() { return query; }, eq() { return query; }, order() { return query; }, limit() { return query; }, returns() { return query; }, async maybeSingle() { return { data: null, error: null }; }, async range() { return { data: null, error: { code: "DENIED" } }; } }; return query; } } as unknown as SupabaseClient;
  await assert.rejects(loadReadinessReport(client, { id: "tenant-a", name: "Tenant A" }), /Unable to load saved report data/);
});

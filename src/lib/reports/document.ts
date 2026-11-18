import { scanChecks, verificationLabels } from "@/lib/assessments/types";
import { evaluateProtection, protectionFlags, type ProtectionObservation } from "@/lib/aws/s3-evidence";
import { riskScore } from "@/lib/risks/checklist";
import { vendorItemStatus, vendorReviewWindow } from "@/lib/vendors/checklist";
import { displayStatus } from "@/lib/exports/documents";
import type { ReadinessReport } from "./model";

const escape = (value: unknown) => String(value ?? "—").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const date = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC") : "Unknown";
const empty = (text: string) => `<p class="empty">${escape(text)}</p>`;
function table(headers: string[], rows: unknown[][]) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th scope="col">${escape(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function observation(scope: string, observed: ProtectionObservation) {
  const outcome = evaluateProtection(observed);
  const label = outcome === "gap" ? "Configuration gap" : outcome === "protected" ? "Protected settings" : "Unknown evidence";
  return `<h3>${escape(scope)}</h3><p><strong>${label}</strong> · ${escape(displayStatus(observed.state))} · ${escape(date(observed.observedAt))}${observed.error ? ` · API result: ${escape(observed.error.code)}` : ""}</p>`
    + table(["Public Access Block flag", "Saved observation"], protectionFlags.map(flag => [flag, observed.flags?.[flag] === true ? "Enabled" : observed.flags?.[flag] === false ? "Disabled" : "Unknown"])) ;
}

export function readinessDocument(report: ReadinessReport) {
  const checks = scanChecks(report.scan);
  const completed = checks.filter(check => check.result);
  const s3 = report.scan?.results.s3_public_access;
  const { today, soon } = vendorReviewWindow(Date.parse(report.generatedAt));
  const policyTitles = new Set<string>();
  const policyRows = report.policies.map(policy => {
    const latest = !policyTitles.has(policy.title); policyTitles.add(policy.title);
    return [policy.title, `v${policy.version}${latest ? " · Latest version" : " · Earlier version"}`, policy.status === "draft" ? "Draft — pending approval" : displayStatus(policy.status), date(policy.updated_at)];
  });
  const templateIds = new Set<string>();
  const riskSections = report.risks.map(run => {
    const latest = !templateIds.has(run.template_id); templateIds.add(run.template_id);
    return `<h3>${escape(run.title)}</h3><p>${latest ? "Latest saved run for this template" : "Historical saved run"} · Updated ${escape(date(run.updated_at))}<br>Reference ${escape(run.id)}</p>`
      + table(["Question / result", "Risk score", "Mitigation / status", "Owner / due date"], run.items.map(item => {
        const score = !item.noRisk && item.review ? riskScore(item.review.likelihood, item.review.impact) : null;
        return [item.question + "\n" + (item.noRisk ? "No risk identified" : item.review ? "Risk identified" : "Unreviewed"),
          item.noRisk || !item.review ? "Not scored" : score ? `Likelihood ${item.review.likelihood}/3 × Impact ${item.review.impact}/3\n${score.score}/9 · ${score.level}` : "Invalid score — review required",
          !item.noRisk && item.review ? (item.review.mitigation || "Mitigation not recorded") + "\n" + displayStatus(item.review.status) : "—",
          !item.noRisk && item.review ? (item.review.owner || "Unassigned") + "\n" + (item.review.dueDate || "No due date") : "—"];
      }));
  }).join("");
  const vendorSections = report.vendors.map(vendor => {
    const items = report.vendorItems.filter(item => item.vendor_id === vendor.id);
    const attention = items.filter(item => item.required && vendorItemStatus(item, today, soon) !== "Complete").length;
    return `<h3>${escape(vendor.name)}</h3><p>${escape(vendor.service || "Service not recorded")} · ${attention} required item(s) need review</p>`
      + (items.length ? table(["Requirement", "Status", "Due / expiry or review", "Evidence / information"], items.map(item => [
        item.label + (item.required ? "\nRequired" : "\nOptional"), vendorItemStatus(item, today, soon),
        `Due: ${item.due_on || "Not set"}\nExpiry/review: ${item.expires_on || "Not set"}`,
        item.kind === "document" ? item.file_name || "Document missing" : item.details || "Information missing",
      ])) : empty("No checklist items saved. Vendor evidence coverage is unknown."));
  }).join("");
  const aws = table(["Technical check", "Saved result", "Collected / findings / recommended action"], checks.map(check => [
    `${check.title}\n${check.source} · ${check.criterion}`, verificationLabels[check.result?.status ?? "not_checked"],
    check.result ? `${date(check.result.checked_at)}\n${check.result.finding}\n${check.result.remediation || "No technical remediation recorded."}` : "No saved result. Evidence is unknown.",
  ]));
  const s3Details = s3?.evidence ? `<h3>S3 collection provenance</h3><p>AWS account ${escape(s3.evidence.awsAccountId)} · Collected ${escape(date(s3.evidence.collectedAt))}<br>Source: ${escape(s3.evidence.source.collector)} · ${escape(s3.evidence.source.operation)} · AWS S3 / S3 Control APIs<br>Inventory: ${escape(s3.evidence.inventory.state)} · ${s3.evidence.inventory.bucketsDiscovered} bucket(s) · ${s3.evidence.inventory.pagesRead} page(s)${s3.evidence.inventory.reason ? ` · ${escape(s3.evidence.inventory.reason)}` : ""}<br>Rule version: ${escape(s3.evaluation?.ruleVersion ?? "Unknown")}</p>`
    + observation("Account-level protection", s3.evidence.account)
    + s3.evidence.buckets.map(bucket => observation(`${bucket.name} · ${bucket.region || "Region unknown"}`, bucket.publicAccessBlock)).join("") : empty("No detailed S3 evidence saved.");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SOC 2 readiness report · ${escape(report.company)}</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f3f6fb;color:#16233b;font:14px/1.6 Arial,Helvetica,sans-serif}.document{max-width:1000px;margin:32px auto;background:#fff;border:1px solid #dae2ef}header{padding:38px;border-top:7px solid #2456cc;border-bottom:1px solid #dae2ef}.brand{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#52627d}h1{font-size:32px;line-height:1.2;margin:18px 0 12px}h2{font-size:23px;margin:0 0 16px;border-bottom:2px solid #dce5f6;padding-bottom:10px;break-after:avoid}h3{font-size:17px;margin:25px 0 8px;break-after:avoid}section{padding:28px 38px;border-bottom:1px solid #dae2ef}.notice{background:#edf3ff;border-left:4px solid #2456cc;padding:14px}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:12px;margin:12px 0 24px;table-layout:fixed}th,td{border:1px solid #dce3ee;text-align:left;padding:10px;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#edf2fa;color:#172b50}thead{display:table-header-group}tr{break-inside:avoid}p,h1,h2,h3,footer{overflow-wrap:anywhere}p{margin:8px 0 14px;orphans:3;widows:3}.empty{color:#52627d}footer{padding:24px 38px;font-size:11px;color:#52627d}@page{size:A4;margin:16mm}@media print{body{background:#fff;font-size:10pt}.document{margin:0;border:0;max-width:none}header{padding:14px 0 20px}section{padding:22px 0}footer{padding:20px 0}h1{font-size:25pt}table{font-size:9pt}.table-wrap{overflow:visible}th{background:#edf2fa;print-color-adjust:exact}}@media(max-width:600px){.document{margin:0;border:0}header,section,footer{padding:22px 18px}h1{font-size:26px}table{min-width:620px}}</style></head><body><article class="document">
<header><div class="brand">Compliance Pilot by Avero</div><h1>SOC 2 readiness report</h1><p><strong>${escape(report.company)}</strong><br>Generated ${escape(date(report.generatedAt))}<br>Selected SOC 2 Security Common Criteria · Confidential — authorized recipients only</p></header>
<section><h2>1. Executive overview</h2><p class="notice">Preliminary readiness information. This report is not a SOC 2 audit, certification, assurance opinion, or proof of operating effectiveness. No overall compliance score or pass is inferred.</p><p>${completed.length} of ${checks.length} listed AWS checks have saved results: ${completed.filter(c => c.result?.status === "passed").length} passed, ${completed.filter(c => c.result?.status === "failed").length} failed, ${completed.filter(c => c.result?.status === "unable_to_verify").length} unable to verify. Checks without results remain not checked.</p><p>${report.policies.length} saved policy version(s), ${report.risks.length} saved risk checklist run(s), and ${report.vendors.length} vendor(s).</p><p>This download uses saved workspace records only. It does not run AWS checks or revalidate uploaded documents. Review evidence age and changes since collection. Snapshot dates may differ across sections.</p></section>
<section><h2>2. Saved AWS findings</h2><p>${report.scan ? `Latest saved assessment: ${escape(report.scan.assessment_id)} · Completed ${escape(date(report.scan.completed_at))}` : "No automated assessment has been saved."}</p>${aws}${s3Details}<p>Account and bucket settings are evaluated separately. Missing configuration is a gap; denied or incomplete evidence is unknown. Public Access Block settings alone do not establish whether a bucket is publicly accessible. This collector covers general-purpose bucket settings, not a complete access-point or public-exposure inventory.</p><p><strong>Next action:</strong> Review failed checks, missing flags, collection errors, and unperformed checks. Obtain organizational evidence separately before making readiness conclusions.</p></section>
<section><h2>3. Policy inventory</h2><p>Document status is the saved workspace review status. Drafts need approval. Approved policies still require implementation and operating evidence. Earlier versions are retained below for context.</p>${policyRows.length ? table(["Policy", "Version", "Review status", "Last saved (UTC)"], policyRows) : empty("No policies saved. Policy readiness has not been established.")}<p><strong>Next action:</strong> Review current versions, approve appropriate drafts, and retain acknowledgment and implementation evidence.</p></section>
<section><h2>4. AWS risk assessment checklists</h2><p>Scores are manually reviewed likelihood × impact (1–3 each): 1–2 low, 3–4 medium, 6–9 high. Unreviewed questions have no score. Historical runs are separate snapshots and should not be added together as current risks.</p>${riskSections || empty("No risk checklist runs saved. Risk assessment evidence is missing.")}<p><strong>Next action:</strong> Complete unreviewed questions; confirm mitigation owners, due dates, and risk acceptance decisions.</p></section>
<section><h2>5. Vendor evidence status</h2><p>Status as of ${escape(today)} UTC. Due soon means within 30 days. A saved filename indicates a document was supplied; its contents have not been independently validated. Private evidence links are excluded.</p>${vendorSections || empty("No vendors saved. Vendor coverage has not been established.")}<p><strong>Next action:</strong> Obtain missing required items, renew expired evidence, and review documents approaching their review dates.</p></section>
<section><h2>6. Scope and limitations</h2><p>This report summarizes saved AWS findings, policy metadata, risk checklist responses, and vendor checklist information for this workspace. It does not replace a review of all SOC 2 criteria, manual control assessments, or a qualified auditor’s work. Policy bodies and private evidence files are available separately within the workspace.</p></section>
<footer>${escape(report.company)} · SOC 2 readiness report · ${escape(date(report.generatedAt))}<br>Prepared with Compliance Pilot by Avero · Confidential</footer></article></body></html>`;
}

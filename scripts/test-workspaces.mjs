import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const base = process.env.WORKSPACE_TEST_BASE_URL ?? "https://compliancepilot.averosafety.com";
assert.ok(base === "https://compliancepilot.averosafety.com" || /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base));
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
assert.ok(url && key, "Configure Supabase before running integration tests.");
const ref = new URL(url).hostname.split(".")[0];
assert.equal(readFileSync("supabase/.temp/project-ref", "utf8").trim(), ref, "Linked project must match the app environment.");

const cli = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx",
  ["--yes", "supabase@3.1.0", "projects", "api-keys", "--reveal", "--yes", "--output", "json"],
  { shell: process.platform === "win32", encoding: "utf8", timeout: 45000, windowsHide: true });
if(cli.status!==0){try{const r=JSON.parse(cli.stdout);console.log("CLI error code:",r.error?.code??r._tag);}catch{}}
assert.equal(cli.status, 0, "The authenticated CLI must have permission to retrieve a server-only administration key.");
function findAdminKey(value) {
  if (typeof value === "string") {
    if (value.startsWith("sb_secret_") && !value.includes("*") && !value.includes("...")) return value;
    try {
      if (JSON.parse(Buffer.from(value.split(".")[1], "base64url")).role === "service_role") return value;
    } catch {}
    return null;
  }
  if (!value || typeof value !== "object") return null;
  for (const child of Object.values(value)) {
    const found = findAdminKey(child);
    if (found) return found;
  }
  return null;
}
const adminKey = findAdminKey(JSON.parse(cli.stdout));
assert.ok(adminKey, "A server-only administration key is required to provision isolated test fixtures.");
const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
const runId = randomUUID();
const users = [];
const organizations = [];
let checks = 0;

function check(condition, message) {
  assert.ok(condition, message);
  checks++;
  console.log("PASS " + message);
}
function expectData(result, message) {
  assert.equal(result.error, null, message);
  assert.ok(result.data, message);
  return result.data;
}
async function makeUser(label) {
  const email = `assessment-test-${runId}-${label}@example.com`;
  const password = randomUUID() + randomUUID();
  const result = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  const user = expectData(result, "Create isolated test account").user;
  assert.ok(user);
  users.push(user.id);
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  expectData(await client.auth.signInWithPassword({ email, password }), "Authenticate test account");
  return { id: user.id, email, password, client };
}
async function makeOrganization(label) {
  const slug = `assessment-test-${runId}-${label}`;
  const organization = expectData(await admin.from("organizations")
    .insert({ name: `Assessment integration test ${label}`, slug }).select("id, slug").single(), "Create isolated test organization");
  organizations.push(organization);
  return organization;
}
function decode(value) {
  return value.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}
function formFrom(html, predicate) {
  for (const match of html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)) {
    if (!predicate(match[1])) continue;
    const form = new FormData();
    for (const input of match[1].matchAll(/<input\b([^>]*)>/g)) {
      const attrs = Object.fromEntries([...input[1].matchAll(/([^\s=]+)="([^"]*)"/g)].map((attr) => [attr[1], decode(attr[2])]));
      if (attrs.name) form.set(attrs.name, attrs.value ?? "");
    }
    return form;
  }
  throw new Error("Expected application form was missing.");
}
function httpSession() {
  const cookies = new Map();
  return async function request(path, form, extra = {}) {
    const headers = { Cookie: [...cookies].map(([name, value]) => name + "=" + value).join("; ") };
    if (form) headers.Origin = base;
    Object.assign(headers, extra);
    const response = await fetch(base + path, {
      method: form ? "POST" : "GET", headers, body: form, redirect: "manual", signal: AbortSignal.timeout(30000),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      const separator = pair.indexOf("=");
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return { status: response.status, location: response.headers.get("location"), headers: response.headers, html: await response.text() };
  };
}
async function login(user) {
  const request = httpSession();
  const page = await request("/sign-in");
  const form = formFrom(page.html, (body) => body.includes('name="email"'));
  form.set("email", user.email);
  form.set("password", user.password);
  const result = await request("/sign-in", form);
  assert.equal(result.status, 303, "App sign-in should redirect.");
  assert.equal(result.location, "/dashboard", "App sign-in should open the dashboard.");
  return request;
}

import { policyTemplates, templateFields } from "../src/lib/policies/templates.ts";

let fixturePrefix;
try {
  const owner = await makeUser("workflow-owner");
  const viewer = await makeUser("workflow-viewer");
  const outside = await makeUser("workflow-outside");
  const org = await makeOrganization("workflow");
  const other = await makeOrganization("workflow-other");
  expectData(await admin.from("organization_members").insert([
    { organization_id: org.id, user_id: owner.id, role: "owner" },
    { organization_id: org.id, user_id: viewer.id, role: "viewer" },
    { organization_id: other.id, user_id: outside.id, role: "owner" },
  ]).select("organization_id"), "Provision memberships");
  const request = await login(owner);
  const viewerRequest = await login(viewer);
  const outsiderRequest = await login(outside);
  const dashboard = await request("/dashboard");
  check(dashboard.status === 200 && dashboard.html.includes("Assessment integration test workflow") &&
    dashboard.html.includes('href="/reports"'), "Dashboard loads the active company and links to Reports");
  const settings = await request("/settings");
  check(settings.status === 200 && settings.html.includes("Settings &amp; Billing"), "Workspace owner can open billing settings");
  let page = await request("/policies");
  const generate = formFrom(page.html, html => html.includes('name="template"'));
  generate.delete("template");
  for (const template of policyTemplates) {
    generate.append("template",template.id);
    for (const field of templateFields(template.body)) generate.set(template.id + "." + field,"Fixture value");
  }
  for(const [name,value] of Object.entries({policy_owner:"Fixture owner",approver:"Fixture approver",scope:"Fixture AWS",effective_date:"2026-11-17",review_cadence:"Annual"})) generate.set(name,value);
  await request("/policies",generate);
  const policies = expectData(await owner.client.from("policies").select("id,title,body,status,created_by,version").eq("organization_id",org.id),"Read generated policies");
  check(policies.length===8,"All eight selected templates generate and persist");
  check(policies.every(p=>p.status==="draft"&&p.created_by===owner.id&&!p.body.includes("{{")),"Draft attribution and template substitution are correct");
  page = await request("/policies");
  const editor = formFrom(page.html, html => html.includes('name="body"'));
  const policyId = editor.get("policy");
  editor.set("body","Edited policy fixture");
  editor.set("intent","save");
  await request("/policies",editor);
  check((await owner.client.from("policies").select("body").eq("id",policyId).single()).data?.body==="Edited policy fixture","Policy edit persists");
  page = await request("/policies");
  const approve = formFrom(page.html, html => html.includes('value="' + policyId + '"'));
  approve.set("body","Edited policy fixture");
  approve.set("intent","approve");
  await request("/policies",approve);
  check((await owner.client.from("policies").select("status").eq("id",policyId).single()).data?.status==="approved","Policy approval persists");
  check(!(await viewerRequest("/policies")).html.includes("Generate policy drafts"),"Viewer has no policy generation controls");
  check((await outside.client.from("policies").select("id").eq("organization_id",org.id)).data.length===0,"Policies are isolated by organization");

  page = await request("/risk-assessments");
  const templateForm = formFrom(page.html,html=>html.includes('name="questions"'));
  templateForm.set("title","Workflow fixture checklist");
  templateForm.set("questions",["Is AWS access reviewed?","Are logs retained?"].join("\n"));
  const templateResponse = await request("/risk-assessments",templateForm);
  check(templateResponse.status===303,"Checklist template creation redirects to saved template");
  const templateId = new URL(templateResponse.location,base).searchParams.get("template");
  page = await request("/risk-assessments?template=" + templateId);
  const start = formFrom(page.html, html=>html.includes("Start assessment"));
  const started = await request("/risk-assessments",start);
  check(started.status===303,"Assessment starts from reusable template");
  const runId = new URL(started.location,base).searchParams.get("run");
  page = await request("/risk-assessments?run="+runId);
  const review = formFrom(page.html,html=>html.includes('name="run"'));
  review.set("likelihood-0","2");review.set("impact-0","3");review.set("mitigation-0","Review roles");
  review.set("owner-0","Fixture owner");review.set("date-0","2026-12-01");review.set("status-0","in_progress");
  review.set("no-risk-1","on");
  await request("/risk-assessments",review);
  const run = expectData(await owner.client.from("risk_checklist_runs").select("items").eq("id",runId).single(),"Read checklist run");
  check(run.items[0].review?.impact===3&&run.items[0].review?.owner==="Fixture owner"&&run.items[1].noRisk===true,"Risk scores, mitigation, owner, due date and no-risk response persist");
  check(!(await viewerRequest("/risk-assessments?run="+runId)).html.includes("Save assessment"),"Viewer has read-only risk run");
  check(!(await outsiderRequest("/risk-assessments?run="+runId)).html.includes("Workflow fixture checklist"),"Foreign risk run is unavailable");
  const assessments = await request("/assessments");
  check(assessments.status===200&&assessments.html.includes("AWS Security Checks")&&!assessments.html.includes("Run AWS S3 Scan"),"AWS assessment page loads without exposing Northstar scan initiation to another organization");

  const vendor = expectData(await owner.client.from("vendors").insert({organization_id:org.id,name:"Workflow fixture vendor"}).select("id").single(),"Create vendor");
  const items = expectData(await owner.client.from("vendor_checklist_items").select("*").eq("vendor_id",vendor.id),"Read vendor checklist");
  check(items.length===6,"Vendor checklist auto-populates");
  const document = items.find(item=>item.item_key==="soc2_report");
  fixturePrefix = org.id+"/vendors/"+vendor.id+"/"+document.id;
  page = await request("/vendors?vendor="+vendor.id);
  const documentForm = formFrom(page.html,html=>html.includes('value="'+document.id+'"')&&html.includes('name="details"'));
  documentForm.set("required","on");documentForm.set("details","Fixture evidence");documentForm.set("due","2026-11-01");documentForm.set("expires","2026-11-02");
  await request("/vendors",documentForm);
  const route="/vendors/evidence?item="+document.id;
  const headers={"Content-Type":"text/plain","X-Evidence-Name":"fixture.txt"};
  const upload = await request(route, "Fixture evidence contents.", headers);
  check(upload.status === 200, upload.status === 200 ? "Private evidence upload succeeds" :
    `Private evidence upload returned ${upload.status}. ${upload.html.slice(0, 240)}`);
  page=await request("/vendors?vendor="+vendor.id);
  check(page.html.includes("Expired"),"Expired evidence is identified in vendor detail");
  const download=await viewerRequest(route);
  check(download.status===303&&await(await fetch(download.location)).text()==="Fixture evidence contents.","Authorized viewer download contains correct evidence");
  check((await viewerRequest(route,"Denied",headers)).status===403,"Viewer cannot upload evidence");
  check((await outsiderRequest(route)).status===404,"Foreign organization cannot download evidence");
  check((await request(route,"Replaced fixture evidence.",headers)).status===200,"Evidence replacement succeeds");
  check((await owner.client.storage.from("compliance-evidence").list(fixturePrefix)).data.length===1,"Evidence replacement removes old object");
  const reports = await request("/reports");
  check(reports.status === 200 && reports.html.includes('href="/reports/download"'), "Report download is visible in the workspace");
  const report = await request("/reports/download");
  check(report.status === 200 && report.headers.get("content-disposition")?.includes("attachment") &&
    report.headers.get("cache-control")?.includes("no-store"), "Report downloads as a private HTML attachment");
  check(report.html.includes("Workflow fixture checklist") && report.html.includes("Workflow fixture vendor") &&
    policies.some(({ title }) => report.html.includes(title)), "Report contains saved risk, vendor, and policy records");
  const viewReport = await viewerRequest("/reports/download");
  const foreignReport = await outsiderRequest("/reports/download");
  check(viewReport.status === 200 && viewReport.html.includes("Workflow fixture vendor") &&
    foreignReport.status === 200 && !foreignReport.html.includes("Workflow fixture vendor"), "Report respects organization boundaries");
  console.log("Completed " + checks + " workspace workflow checks.");
} finally {
  let failed=false;
  if(fixturePrefix){
    const list=await admin.storage.from("compliance-evidence").list(fixturePrefix);
    const paths=(list.data??[]).filter(f=>f.id).map(f=>fixturePrefix+"/"+f.name);
    if(paths.length)failed=!!(await admin.storage.from("compliance-evidence").remove(paths)).error;
    failed ||= !!list.error;
  }
  for(const org of organizations) failed=!!(await admin.from("organizations").delete().eq("id",org.id).eq("slug",org.slug)).error||failed;
  for(const id of users) failed=!!(await admin.auth.admin.deleteUser(id)).error||failed;
  if(failed)throw Error("Fixture cleanup failed.");
  console.log("Removed isolated workflow fixtures.");
}

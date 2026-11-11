import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const base = process.env.ASSESSMENT_TEST_BASE_URL ?? "http://127.0.0.1:3187";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
assert.ok(url && key, "Configure Supabase before running integration tests.");
const ref = new URL(url).hostname.split(".")[0];
assert.equal(readFileSync("supabase/.temp/project-ref", "utf8").trim(), ref, "Linked project must match the app environment.");

const cli = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx",
  ["--yes", "supabase@3.1.0", "projects", "api-keys", "--reveal", "--output", "json"],
  { shell: process.platform === "win32", encoding: "utf8", timeout: 45000, windowsHide: true });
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
  return async function request(path, form) {
    const headers = { Cookie: [...cookies].map(([name, value]) => name + "=" + value).join("; ") };
    if (form) headers.Origin = base;
    const response = await fetch(base + path, {
      method: form ? "POST" : "GET", headers, body: form, redirect: "manual", signal: AbortSignal.timeout(30000),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      const separator = pair.indexOf("=");
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return { status: response.status, location: response.headers.get("location"), html: await response.text() };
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
try {
  const memberA = await makeUser("member-a");
  const memberB = await makeUser("member-b");
  const outsider = await makeUser("no-membership");
  const viewer = await makeUser("viewer");
  const orgA = await makeOrganization("a");
  const orgB = await makeOrganization("b");
  expectData(await admin.from("organization_members").insert([
    { organization_id: orgA.id, user_id: memberA.id, role: "member" },
    { organization_id: orgB.id, user_id: memberB.id, role: "member" },
    { organization_id: orgA.id, user_id: viewer.id, role: "viewer" },
  ]).select("organization_id"), "Provision fixture memberships");
  const framework = expectData(await memberA.client.from("frameworks").select("id").eq("code", "SOC2-SECURITY").single(), "Load existing framework");
  const controls = expectData(await memberA.client.from("controls").select("id, code").eq("framework_id", framework.id).order("code"), "Load existing controls");
  check(controls.length === 8, "Authenticated member can read all eight existing starter controls.");

  const requestA = await login(memberA);
  const status = await viewer.client.rpc("assessment_aws_status", { p_organization: orgA.id });
  const migrated = status.error?.code !== "PGRST202";
  const firstPage = await requestA("/assessments");
  check(firstPage.status === 200 && controls.every(({ code }) => firstPage.html.includes(code)),
    "Authenticated assessment workspace displays the eight starter controls.");
  check(firstPage.html.includes(migrated ? "Connect your AWS account to start automated security assessments." : "Automated assessment setup is pending."),
    "Assessment workspace shows the appropriate empty state.");
  check(firstPage.html.includes("Not checked") && firstPage.html.includes("Not automatable")
    && !/Save control|Create an assessment|Resume an assessment|<textarea/i.test(firstPage.html),
    "Workspace shows technical check states without manual review controls.");

  const assessmentA = expectData(await memberA.client.from("assessments").insert({
    organization_id: orgA.id, framework_id: framework.id, name: "Historical manual assessment",
  }).select("id").single(), "Create isolated historical assessment fixture");
  const notes = "Historical self-reported evidence marker";
  const historical = expectData(await memberA.client.from("assessment_findings").insert({
    organization_id: orgA.id, assessment_id: assessmentA.id, framework_id: framework.id,
    control_id: controls[0].id, status: "implemented", notes,
  }).select("id").single(), "Create isolated historical finding fixture");

  const dashboard = await requestA("/dashboard?organization=" + orgB.id);
  check(dashboard.status === 200 && dashboard.html.includes("Assessment integration test a")
    && dashboard.html.includes("Checks completed") && !dashboard.html.includes("100%")
    && !dashboard.html.includes("Northstar Labs") && !dashboard.html.includes(notes),
    "Dashboard uses the signed-in organization and excludes manual reviews from automation metrics.");
  check(!(await requestA("/assessments")).html.includes(notes), "Historical notes are absent from automated findings.");
  const retained = expectData(await memberA.client.from("assessment_findings").select("status, notes")
    .eq("id", historical.id).single(), "Read retained historical finding");
  check(retained.notes === notes && retained.status === "implemented", "Historical manual finding remains intact.");

  const forbiddenPage = await requestA("/assessments?organization=" + orgB.id);
  check(forbiddenPage.html.includes("Workspace unavailable"), "A foreign organization cannot be selected.");
  const hidden = expectData(await memberB.client.from("assessment_findings").select("id")
    .eq("id", historical.id), "Check cross-organization RLS");
  check(hidden.length === 0, "Foreign members cannot read historical findings.");
  const requestViewer = await login(viewer);
  const viewerPage = await requestViewer("/assessments");
  check(viewerPage.status === 200 && viewerPage.html.includes("AWS technical checks")
    && !/Save control|Create an assessment|Resume an assessment|<textarea/i.test(viewerPage.html),
    "Viewer can read the workspace without manual review controls.");
  if (migrated) {
    check(expectData(status, "Read AWS connection state as viewer") === "not_connected",
      "Viewer can read its organization connection state.");
    const foreign = await viewer.client.rpc("assessment_aws_status", { p_organization: orgB.id });
    check(!foreign.error && foreign.data === null, "AWS connection state is hidden across organizations.");
    for (const actor of [memberA, viewer]) {
      const write = await actor.client.from("automated_assessment_scans").insert({
        organization_id: orgA.id, assessment_id: assessmentA.id, completed_at: new Date().toISOString(),
        results: { s3_public_access: { status: "passed" } },
      });
      check(write.error?.code === "42501", "Customer roles cannot publish automated results.");
    }
  } else {
    console.log("SKIP automated scan table and connection RPC permission checks pending migration.");
  }

  const requestOutsider = await login(outsider);
  check((await requestOutsider("/dashboard")).location === "/onboarding"
    && (await requestOutsider("/onboarding")).html.includes("Create your company workspace"),
    "Authenticated user without membership reaches onboarding.");
  const outsiderRecords = expectData(await outsider.client.from("assessments").select("id"), "No-membership assessment read");
  check(outsiderRecords.length === 0, "RLS hides assessments from a user without membership.");

  const anonymous = httpSession();
  for (const path of ["/dashboard", "/onboarding", "/assessments", "/integrations", "/company-profile", "/policies", "/risk-register", "/vendors", "/reports", "/settings"]) {
    const response = await anonymous(path);
    check(response.status === 307 && new URL(response.location, base).pathname === "/sign-in", "Guests are redirected from " + path + ".");
  }
  check((await anonymous("/demo/assessments")).html.includes("read-only demo assessment"), "Signed-out assessment demo still works.");
  const demo = await requestA("/demo/assessments");
  check(demo.html.includes("Demo workspace") && !demo.html.includes("Historical self-reported evidence marker"), "Explicit demo mode stays separate from customer records.");
  const landing = await anonymous("/");
  check(landing.html.includes("Made Simple.") && !landing.html.includes("Northstar Labs"), "The public landing page is the home route.");
  check((await anonymous("/demo")).html.includes("Northstar Labs"), "The original dashboard is available in the dedicated demo.");
  expectData(await admin.from("organization_members").insert({
    organization_id: orgB.id, user_id: memberA.id, role: "member",
  }).select("organization_id"), "Add an isolated multi-organization membership");
  const multiPage = await requestA("/assessments?organization=" + orgB.id);
  check(multiPage.html.includes("Choose organization") && multiPage.html.includes("Assessment integration test b"),
    "A user with two memberships can explicitly switch to the second organization's assessment.");
  const memberIntegrations = await requestA("/integrations?organization=" + orgA.id);
  check(memberIntegrations.html.includes("Choose an organization where you are an owner or administrator")
    && !memberIntegrations.html.includes('name="roleArn"'), "A regular member cannot access AWS setup.");
  const viewerIntegrations = await requestViewer("/integrations?organization=" + orgA.id);
  check(viewerIntegrations.html.includes("Choose an organization where you are an owner or administrator")
    && !viewerIntegrations.html.includes('name="roleArn"'), "A viewer cannot access AWS setup.");
  expectData(await admin.from("organization_members").update({ role: "admin" })
    .eq("organization_id", orgA.id).eq("user_id", memberA.id).select("organization_id"), "Promote isolated fixture member for AWS authorization test");
  const adminIntegrations = await requestA("/integrations?organization=" + orgA.id);
  check(adminIntegrations.status === 200 && adminIntegrations.html.includes("Set up the AWS IAM role")
    && adminIntegrations.html.includes("Not connected"), "An organization administrator sees AWS setup without a fabricated connection.");
  const foreignIntegrations = await requestA("/integrations?organization=" + orgB.id);
  check(foreignIntegrations.html.includes("Choose an organization where you are an owner or administrator")
    && !foreignIntegrations.html.includes("Set up the AWS IAM role"), "AWS setup is blocked for a different organization where the user is only a member.");

  const signupPage = await anonymous("/sign-up");
  check(signupPage.status === 200 && signupPage.html.includes("Create your account"), "Registration page is public.");
  const recoveryPage = await anonymous("/reset-password");
  check(recoveryPage.status === 200 && recoveryPage.html.includes("Send reset link"), "Password reset request page is public.");

  // Supabase generates real single-use links without emailing an unrelated inbox.
  const email = "assessment-test-" + runId + "-signup@example.com";
  const password = randomUUID() + randomUUID();
  const signup = expectData(await admin.auth.admin.generateLink({ type: "signup", email, password }), "Generate isolated signup confirmation");
  users.push(signup.user.id);
  const requestSignup = httpSession();
  const confirmPath = "/auth/confirm?type=email&token_hash=" + encodeURIComponent(signup.properties.hashed_token);
  const confirmPage = await requestSignup(confirmPath);
  const confirmation = formFrom(confirmPage.html, (body) => body.includes('name="token"'));
  const confirmed = await requestSignup(confirmPath, confirmation);
  check(confirmed.status === 303 && confirmed.location === "/dashboard"
    && (await requestSignup("/dashboard")).location === "/onboarding", "Real email confirmation establishes a session and opens onboarding.");

  const onboarding = await requestSignup("/onboarding");
  const companyForm = formFrom(onboarding.html, (body) => body.includes('name="company"'));
  const companyName = "Onboarding integration test " + runId;
  companyForm.set("company", companyName);
  companyForm.set("website", "https://example.test");
  const companyResult = await requestSignup("/onboarding", companyForm);
  const companyMembership = expectData(await admin.from("organization_members").select("organization_id, role")
    .eq("user_id", signup.user.id), "Check onboarding fixture membership");
  if (companyMembership.length) {
    const company = expectData(await admin.from("organizations").select("id, slug, name, website")
      .eq("id", companyMembership[0].organization_id).single(), "Read created fixture company");
    organizations.push(company);
    check(companyResult.location === "/dashboard" && companyMembership.length === 1 && companyMembership[0].role === "owner"
      && company.name === companyName && company.website === "https://example.test/", "Hosted onboarding creates the company and owner membership.");
    check((await requestSignup("/dashboard")).html.includes(companyName), "Created company appears on the customer dashboard.");
  } else {
    check(companyResult.location === "/onboarding?error=setup", "Onboarding reports the pending hosted migration without creating partial data.");
  }

  const recovery = expectData(await admin.auth.admin.generateLink({ type: "recovery", email }), "Generate isolated password recovery");
  const requestRecovery = httpSession();
  const recoveryPath = "/auth/confirm?type=recovery&token_hash=" + encodeURIComponent(recovery.properties.hashed_token);
  const recoveryConfirm = formFrom((await requestRecovery(recoveryPath)).html, (body) => body.includes('name="token"'));
  check((await requestRecovery(recoveryPath, recoveryConfirm)).location === "/reset-password?mode=update", "Real recovery token opens password update.");
  const updatePage = await requestRecovery("/reset-password?mode=update");
  const update = formFrom(updatePage.html, (body) => body.includes('name="confirmation"'));
  const newPassword = randomUUID() + randomUUID();
  update.set("password", newPassword);
  update.set("confirmation", newPassword);
  const updated = await requestRecovery("/reset-password?mode=update", update);
  check(updated.location === "/sign-in?reset=1", "Password update succeeds and signs out the recovery session.");
  const afterReset = await login({ email, password: newPassword });
  const afterResetPage = await afterReset("/dashboard");
  check(companyMembership.length ? afterResetPage.html.includes(companyName) : afterResetPage.location === "/onboarding", "The new password signs in to the correct workspace state.");
  const accountPage = await requestA("/sign-in");
  const logout = formFrom(accountPage.html, (body) => body.includes("Sign out"));
  await requestA("/sign-in", logout);
  check((await requestA("/dashboard")).status === 307, "Signing out protects the dashboard again.");
  const signedBackIn = await login(memberA);
  check((await signedBackIn("/dashboard")).html.includes("Assessment integration test a"), "The workspace persists after signing back in.");
  console.log("Completed " + checks + " authenticated integration checks.");
} finally {
  let cleanupFailed = false;
  for (const organization of organizations) {
    const result = await admin.from("organizations").delete().eq("id", organization.id).eq("slug", organization.slug);
    cleanupFailed ||= !!result.error;
  }
  for (const id of users) {
    const result = await admin.auth.admin.deleteUser(id);
    cleanupFailed ||= !!result.error;
  }
  if (cleanupFailed) throw new Error("Fixture cleanup needs attention. Only fixture IDs created by this run were targeted.");
  console.log("Removed this run's isolated test organizations and test accounts.");
}

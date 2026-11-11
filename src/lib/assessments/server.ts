import "server-only";
import { createSupabaseClient } from "@/lib/supabase/server";
import { isUuid, starterCodes, type Assessment, type Control, type Finding, type Membership, type Organization } from "./types";

export class AssessmentAccessError extends Error {}

export async function authenticatedAssessmentClient(readOnly: boolean) {
  const client = await createSupabaseClient(readOnly);
  if (!client) return null;
  const { data, error } = await client.auth.getUser();
  if (error && (error.name === "AuthRetryableFetchError" || (error.status ?? 0) >= 500)) {
    throw new AssessmentAccessError("Unable to check your session. Try again.");
  }
  return data.user ? { client, user: data.user } : null;
}

export async function loadAssessmentWorkspace(organizationId?: string, assessmentId?: string) {
  const auth = await authenticatedAssessmentClient(true);
  if (!auth) return { kind: "guest" as const };
  const { client, user } = auth;
  const membershipResult = await client.from("organization_members")
    .select("organization_id, role").eq("user_id", user.id).returns<Membership[]>();
  if (membershipResult.error) throw new AssessmentAccessError("Unable to load organization access. Try again.");
  const memberships = membershipResult.data ?? [];
  if (!memberships.length) return { kind: "no-membership" as const };

  const organizationResult = await client.from("organizations").select("id, name")
    .in("id", memberships.map((membership) => membership.organization_id)).order("name").returns<Organization[]>();
  if (organizationResult.error) throw new AssessmentAccessError("Unable to load organizations. Try again.");
  const organizations = organizationResult.data ?? [];
  const organization = organizationId ? organizations.find(({ id }) => id === organizationId) : organizations[0];
  if (!organization || (organizationId && !isUuid(organizationId)) || (assessmentId && !isUuid(assessmentId))) {
    return { kind: "unavailable" as const };
  }
  const membership = memberships.find(({ organization_id }) => organization_id === organization.id)!;

  const frameworkResult = await client.from("frameworks").select("id").eq("code", "SOC2-SECURITY").single();
  if (frameworkResult.error) throw new AssessmentAccessError("The SOC 2 Security catalog is unavailable. Contact your workspace administrator.");
  const frameworkId: string = frameworkResult.data.id;
  const [controlResult, assessmentResult] = await Promise.all([
    client.from("controls").select("id, code, criterion, title, description")
      .eq("framework_id", frameworkId).in("code", starterCodes).order("code").returns<Control[]>(),
    client.from("assessments").select("id, organization_id, framework_id, name, status, created_at")
      .eq("organization_id", organization.id).eq("framework_id", frameworkId)
      .order("created_at", { ascending: false }).limit(50).returns<Assessment[]>(),
  ]);
  if (controlResult.error || assessmentResult.error) throw new AssessmentAccessError("Unable to load your assessment workspace. Try again.");
  const controls = controlResult.data ?? [];
  if (controls.length !== starterCodes.length) throw new AssessmentAccessError("Some starter controls are unavailable. Contact your workspace administrator.");
  const assessments = assessmentResult.data ?? [];
  let assessment: Assessment | undefined = assessments[0];
  if (assessmentId) {
    const selected = await client.from("assessments").select("id, organization_id, framework_id, name, status, created_at")
      .eq("id", assessmentId).eq("organization_id", organization.id).eq("framework_id", frameworkId)
      .returns<Assessment[]>().maybeSingle();
    if (selected.error) throw new AssessmentAccessError("Unable to load this assessment. Try again.");
    if (!selected.data) return { kind: "unavailable" as const };
    assessment = selected.data;
    if (!assessments.some(({ id }) => id === assessment!.id)) assessments.push(assessment);
  }
  let findings: Finding[] = [];
  if (assessment) {
    const result = await client.from("assessment_findings").select("id, control_id, status, notes, updated_at")
      .eq("organization_id", organization.id).eq("assessment_id", assessment.id).returns<Finding[]>();
    if (result.error) throw new AssessmentAccessError("Unable to load saved control assessments. Try again.");
    findings = result.data ?? [];
  }
  return { kind: "workspace" as const, organization, organizations, membership, controls, assessments, assessment, findings };
}

export async function writableAssessmentAccess(organizationId: string) {
  if (!isUuid(organizationId)) throw new AssessmentAccessError("This organization is unavailable.");
  const auth = await authenticatedAssessmentClient(false);
  if (!auth) throw new AssessmentAccessError("Sign in again before saving.");
  const { data, error } = await auth.client.from("organization_members").select("role")
    .eq("organization_id", organizationId).eq("user_id", auth.user.id).maybeSingle();
  if (error || !data || !["owner", "admin", "member"].includes(data.role)) {
    throw new AssessmentAccessError("You do not have permission to save assessments in this organization.");
  }
  return auth.client;
}

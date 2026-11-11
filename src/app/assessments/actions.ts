"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AssessmentAccessError, writableAssessmentAccess } from "@/lib/assessments/server";
import { assessmentUrl, isUuid, starterCodes, statusOptions, type AssessmentStatus, type CreateState, type SaveState } from "@/lib/assessments/types";

function textField(data: FormData, field: string) {
  const value = data.get(field);
  if (typeof value !== "string") throw new AssessmentAccessError("Some form fields are missing. Reload the page and try again.");
  return value;
}

export async function createAssessment(_previous: CreateState, data: FormData): Promise<CreateState> {
  let destination: string;
  try {
    const organizationId = textField(data, "organizationId");
    const name = textField(data, "name").trim();
    if (!name || name.length > 120) return { message: "Enter an assessment name of 1–120 characters." };
    const client = await writableAssessmentAccess(organizationId);
    const framework = await client.from("frameworks").select("id").eq("code", "SOC2-SECURITY").single();
    if (framework.error) return { message: "The SOC 2 Security catalog is unavailable. Contact your administrator." };
    const result = await client.from("assessments").insert({
      organization_id: organizationId,
      framework_id: framework.data.id,
      name,
      status: "in_progress",
    }).select("id").single();
    if (result.error) return { message: "Unable to create the assessment. Reload to check existing assessments before trying again." };
    destination = assessmentUrl(organizationId, result.data.id);
  } catch (error) {
    return { message: error instanceof AssessmentAccessError ? error.message : "Unable to create the assessment. Try again." };
  }
  revalidatePath("/assessments");
  redirect(destination);
}

export async function saveFinding(previous: SaveState, data: FormData): Promise<SaveState> {
  try {
    const organizationId = textField(data, "organizationId");
    const assessmentId = textField(data, "assessmentId");
    const controlId = textField(data, "controlId");
    const status = textField(data, "status");
    const notes = textField(data, "notes");
    const updatedAt = textField(data, "updatedAt");
    if (!isUuid(assessmentId) || !isUuid(controlId) || notes.length > 10000) {
      return { ...previous, success: false, message: "Check the control and keep notes within 10,000 characters." };
    }
    const client = await writableAssessmentAccess(organizationId);
    const framework = await client.from("frameworks").select("id").eq("code", "SOC2-SECURITY").single();
    if (framework.error) return { ...previous, success: false, message: "The SOC 2 Security catalog is unavailable." };
    const assessment = await client.from("assessments").select("id, framework_id")
      .eq("id", assessmentId).eq("organization_id", organizationId).eq("framework_id", framework.data.id).maybeSingle();
    if (assessment.error || !assessment.data) return { ...previous, success: false, message: "This assessment is unavailable." };
    const control = await client.from("controls").select("id")
      .eq("id", controlId).eq("framework_id", assessment.data.framework_id).in("code", starterCodes).maybeSingle();
    if (control.error || !control.data) return { ...previous, success: false, message: "This control is unavailable." };

    const existing = await client.from("assessment_findings").select("id, status, updated_at")
      .eq("organization_id", organizationId).eq("assessment_id", assessmentId).eq("control_id", controlId).maybeSingle();
    if (existing.error) return { ...previous, success: false, message: "Unable to check the saved version. Try again." };
    const supportedStatus = statusOptions.some(({ value }) => value === status)
      || (status === "not_applicable" && existing.data?.status === "not_applicable");
    if (!supportedStatus) return { ...previous, success: false, message: "Choose an available assessment status." };

    // Matching the saved timestamp prevents a stale form from overwriting a teammate's work.
    if ((existing.data?.updated_at ?? "") !== updatedAt) {
      return { ...previous, success: false, message: "This control changed since you opened it. Your edits are still here. Reload to review the saved version before editing again." };
    }
    const result = existing.data
      ? await client.from("assessment_findings").update({ status, notes })
        .eq("organization_id", organizationId).eq("assessment_id", assessmentId).eq("id", existing.data.id)
        .eq("updated_at", updatedAt).select("updated_at").maybeSingle()
      : await client.from("assessment_findings").insert({
        organization_id: organizationId,
        assessment_id: assessmentId,
        framework_id: assessment.data.framework_id,
        control_id: controlId,
        status,
        notes,
      }).select("updated_at").single();

    if (result.error?.code === "23505" || (!result.error && !result.data)) {
      return { ...previous, success: false, message: "Another update was saved first. Reload to review the saved version before editing again." };
    }
    if (result.error || !result.data) return { ...previous, success: false, message: "Unable to save this control. Your edits are still here. Try again." };
    revalidatePath("/assessments");
    return { success: true, message: "Saved to your organization.", updatedAt: result.data.updated_at, savedStatus: status as AssessmentStatus, savedNotes: notes };
  } catch (error) {
    return { ...previous, success: false, message: error instanceof AssessmentAccessError ? error.message : "Unable to save. Your edits are still here. Try again." };
  }
}

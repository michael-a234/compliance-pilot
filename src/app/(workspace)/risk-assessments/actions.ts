"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/workspace";
import { riskScore, type ChecklistItem, type RiskReview } from "@/lib/risks/checklist";

const path = "/risk-assessments";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const canEdit = (role: string) => ["owner", "admin", "member"].includes(role);

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function saveTemplate(_: string, form: FormData) {
  const { client, organization, role } = await requireWorkspace();
  if (!canEdit(role)) return "You have read-only access.";
  const id = field(form, "template");
  const revision = field(form, "revision");
  const title = field(form, "title");
  const questions = field(form, "questions").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!title || title.length > 120 || !questions.length || questions.length > 30 || questions.some((q) => q.length > 400)) {
    return "Enter a title and 1–30 questions, up to 400 characters each.";
  }
  const values = { title, questions };
  if (id && (!uuid.test(id) || !revision)) return "Select a valid template.";
  const result = id
    ? await client.from("risk_checklist_templates").update({ ...values, updated_at: new Date().toISOString() })
      .eq("organization_id", organization.id).eq("id", id).eq("updated_at", revision).select("id").maybeSingle()
    : await client.from("risk_checklist_templates").insert({ ...values, organization_id: organization.id }).select("id").single();
  if (result.error || !result.data) return "Could not save the template. Refresh to check for newer changes.";
  revalidatePath(path);
  if (!id) redirect(`${path}?template=${result.data.id}`);
  return "Template saved.";
}

export async function startRun(_: string, form: FormData) {
  const { client, organization, role } = await requireWorkspace();
  if (!canEdit(role)) return "You have read-only access.";
  const id = field(form, "template");
  if (!uuid.test(id)) return "Select a valid template.";
  const template = await client.from("risk_checklist_templates").select("id, title, questions")
    .eq("organization_id", organization.id).eq("id", id).maybeSingle();
  if (template.error || !template.data) return "The checklist template is unavailable.";
  const items = (template.data.questions as string[]).map((question) => ({ question, review: null }));
  const result = await client.from("risk_checklist_runs").insert({
    organization_id: organization.id, template_id: id, title: template.data.title, items,
  }).select("id").single();
  if (result.error) return "Could not start the assessment.";
  revalidatePath(path);
  redirect(`${path}?run=${result.data.id}`);
}

export async function saveRun(_: string, form: FormData) {
  const { client, organization, role } = await requireWorkspace();
  if (!canEdit(role)) return "You have read-only access.";
  const id = field(form, "run");
  if (!uuid.test(id)) return "Select a valid assessment.";
  const run = await client.from("risk_checklist_runs").select("items, updated_at")
    .eq("organization_id", organization.id).eq("id", id).maybeSingle();
  if (run.error || !run.data) return "The assessment is unavailable.";
  if (run.data.updated_at !== field(form, "revision")) return "This assessment changed. Refresh before editing again.";
  const items = (run.data.items as ChecklistItem[]).map((item) => ({ ...item }));
  for (const [index, item] of items.entries()) {
    item.noRisk = form.get(`no-risk-${index}`) === "on";
    if (item.noRisk) {
      item.review = null;
      continue;
    }
    const likelihood = field(form, `likelihood-${index}`);
    const impact = field(form, `impact-${index}`);
    const mitigation = field(form, `mitigation-${index}`);
    const owner = field(form, `owner-${index}`);
    const dueDate = field(form, `date-${index}`);
    const status = field(form, `status-${index}`) as RiskReview["status"];
    if (!likelihood && !impact && !mitigation && !owner && !dueDate && status === "open") {
      item.review = null;
      continue;
    }
    const date = new Date(dueDate + "T00:00:00Z");
    if (!riskScore(Number(likelihood), Number(impact))
      || !mitigation || mitigation.length > 2000 || !owner || owner.length > 120
      || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== dueDate
      || !["open", "in_progress", "done"].includes(status)) {
      return `Item ${index + 1} needs valid scores, a mitigation, an owner, and a due date.`;
    }
    item.review = { likelihood: Number(likelihood), impact: Number(impact), mitigation, owner, dueDate, status };
  }
  const saved = await client.from("risk_checklist_runs").update({ items, updated_at: new Date().toISOString() })
    .eq("organization_id", organization.id).eq("id", id).eq("updated_at", run.data.updated_at).select("id").maybeSingle();
  if (saved.error || !saved.data) return "Could not save the assessment. Refresh to check for newer changes.";
  revalidatePath(path);
  return "Assessment saved.";
}

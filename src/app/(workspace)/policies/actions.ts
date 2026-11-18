"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/workspace";
import { policyTemplates, sharedPolicyFields, templateFields } from "@/lib/policies/templates";

type Feedback = { message: string; ok: boolean };

function readField(form: FormData, name: string, max = 500) {
  const value = form.get(name);
  return typeof value === "string" && value.trim().length <= max ? value.trim() : "";
}

export async function generatePolicies(_: Feedback, form: FormData): Promise<Feedback> {
  const { client, organization, role } = await requireWorkspace();
  if (role !== "owner") return { ok: false, message: "Only the workspace owner can generate policies." };
  const selected = form.getAll("template");
  const templates = policyTemplates.filter(({ id }) => selected.includes(id));
  if (!templates.length || templates.length !== selected.length) return { ok: false, message: "Choose at least one listed template." };
  const shared = sharedPolicyFields.map((key) => readField(form, key));
  if (shared.some((value) => !value) || !/^\d{4}-\d{2}-\d{2}$/.test(shared[3])) {
    return { ok: false, message: "Complete the shared policy details." };
  }
  const effectiveDate = new Date(shared[3] + "T00:00:00Z");
  if (!Number.isFinite(effectiveDate.valueOf()) || effectiveDate.toISOString().slice(0, 10) !== shared[3]) {
    return { ok: false, message: "Enter a valid effective date." };
  }
  const { data, error } = await client.from("policies").select("title, version")
    .eq("organization_id", organization.id).in("title", templates.map(({ title }) => title));
  if (error) return { ok: false, message: "Could not load policy versions. Try again." };
  const drafts = [];
  for (const template of templates) {
    const fields = new Map(templateFields(template.body).map((field) => [field, readField(form, `${template.id}.${field}`)]));
    if ([...fields.values()].some((value) => !value)) return { ok: false, message: `Complete all details for ${template.title}.` };
    const version = 1 + Math.max(0, ...data.filter((record) => record.title === template.title).map((record) => record.version));
    const content = template.body.replace(/\{\{([a-z_]+)\}\}/g, (_, field: string) => fields.get(field) ?? "");
    const [owner, approver, scope, effectiveDate, cadence] = shared;
    drafts.push({
      organization_id: organization.id, title: template.title, version, status: "draft",
      body: [
        `${organization.name} · Version ${version}`,
        `Owner: ${owner}\nApprover: ${approver}\nScope: ${scope}\nEffective date: ${effectiveDate}\nReview cadence: ${cadence}`,
        `1. Policy requirements\n\n${content}`,
        `2. Readiness evidence\n\nSupports ${template.support}.\n${template.evidence}`,
      ].join("\n\n"),
    });
  }
  const saved = await client.from("policies").insert(drafts);
  if (saved.error) return { ok: false, message: "Could not save the drafts. Refresh and try again." };
  revalidatePath("/policies");
  return { ok: true, message: "Drafts saved. Review them below." };
}

export async function updatePolicy(_: Feedback, form: FormData): Promise<Feedback> {
  const { client, organization, role } = await requireWorkspace();
  if (role !== "owner") return { ok: false, message: "Only the workspace owner can edit or approve policies." };
  const id = readField(form, "policy");
  const original = readField(form, "revision");
  const body = readField(form, "body", 32000);
  if (!id || !body || !original) return { ok: false, message: "Enter policy text before saving." };
  const approved = form.get("intent") === "approve";
  const result = await client.from("policies").update({ body, status: approved ? "approved" : "draft" })
    .eq("id", id).eq("organization_id", organization.id).eq("status", "draft").eq("updated_at", original).select("id").maybeSingle();
  if (result.error || !result.data) return { ok: false, message: "The draft could not be saved. Refresh to check for changes." };
  revalidatePath("/policies");
  return { ok: true, message: approved ? "Policy approved." : "Draft saved." };
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/workspace";
import { vendorUuid } from "@/lib/vendors/checklist";

const canWrite = (role: string) => ["owner", "admin", "member"].includes(role);

function text(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function validDate(value: string) {
  if (!value) return true;
  const date = new Date(value + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export async function createVendor(_: string, form: FormData) {
  const { client, organization, role } = await requireWorkspace();
  if (!canWrite(role)) return "You have read-only access.";
  const name = text(form, "name");
  const service = text(form, "service");
  const id = text(form, "vendor");
  if (!name || name.length > 120 || service.length > 240) return "Enter a vendor name and a short service description.";
  if (id && !vendorUuid.test(id)) return "Could not find the vendor.";
  const values = { name, service: service || null };
  const result = id
    ? await client.from("vendors").update(values).eq("organization_id", organization.id).eq("id", id).select("id").single()
    : await client.from("vendors").insert({ ...values, organization_id: organization.id }).select("id").single();
  if (result.error) return result.error.code === "23505" ? "A vendor with that name already exists." : "Could not save the vendor.";
  revalidatePath("/vendors");
  if (id) return "Vendor details saved.";
  redirect(`/vendors?vendor=${result.data.id}`);
}

export async function saveVendorItem(_: string, form: FormData) {
  const { client, organization, role } = await requireWorkspace();
  if (!canWrite(role)) return "You have read-only access.";
  const id = text(form, "item");
  const details = text(form, "details");
  const due = text(form, "due");
  const expires = text(form, "expires");
  if (!vendorUuid.test(id) || details.length > 2000 || !validDate(due) || !validDate(expires)) return "Check the item details and dates.";
  const result = await client.from("vendor_checklist_items").update({
    details, due_on: due || null, expires_on: expires || null, required: form.get("required") === "on",
  }).eq("organization_id", organization.id).eq("id", id).select("id").maybeSingle();
  if (result.error || !result.data) return "Could not save the checklist item.";
  revalidatePath("/vendors");
  return "Checklist item saved.";
}

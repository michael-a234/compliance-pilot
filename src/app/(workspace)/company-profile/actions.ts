"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/workspace";
import { profileFields, type Profile } from "./fields";

export async function saveProfile(_: string, form: FormData) {
  const { client, organization, role } = await requireWorkspace();
  if (!["owner", "admin"].includes(role)) return "Only workspace owners and admins can edit the company profile.";
  const values: Profile = {};
  for (const { key, label, max } of profileFields) {
    const raw = form.get(key);
    if (typeof raw !== "string" || raw.trim().length > max) return `Check the ${label.toLowerCase()} field.`;
    const value = raw.trim();
    if (key === "name" && !value) return "Enter a company name.";
    if (key === "website" && value) {
      try {
        const url = new URL(value);
        if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error();
      } catch { return "Enter a complete website URL beginning with https:// or http://."; }
    }
    if (key === "security_contact" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "Enter a valid security contact email.";
    if (key === "employee_count" && value && !/^\d+$/.test(value)) return "Enter a whole, nonnegative employee count.";
    values[key] = value ? key === "employee_count" ? Number(value) : value : null;
  }
  const updated = await client.from("organizations").update(values)
    .eq("id", organization.id).eq("updated_at", form.get("revision")).select("id").maybeSingle();
  if (updated.error || !updated.data) return "Could not save company details. Refresh and check for new changes.";
  revalidatePath("/", "layout");
  return "Company profile saved.";
}

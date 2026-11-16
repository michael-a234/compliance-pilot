export type VendorItem = {
  id: string;
  label: string;
  kind: "information" | "document";
  required: boolean;
  details: string;
  due_on: string | null;
  expires_on: string | null;
  file_name: string | null;
};

export const maxVendorEvidenceBytes = 10 * 1024 * 1024;
export const vendorEvidenceTypes = ["application/pdf", "image/png", "image/jpeg", "text/plain"] as const;
export const vendorUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function vendorReviewWindow(now = Date.now()) {
  const date = (milliseconds: number) => new Date(milliseconds).toISOString().slice(0, 10);
  return { today: date(now), soon: date(now + 30 * 86400000) };
}

export function vendorItemStatus(item: VendorItem, today: string, soon: string) {
  const complete = item.kind === "document" ? !!item.file_name : !!item.details.trim();
  if (complete && item.expires_on && item.expires_on < today) return "Expired";
  if (!complete && !item.required) return "Optional";
  if (!complete && item.due_on && item.due_on < today) return "Missing · overdue";
  if (!complete && item.due_on && item.due_on <= soon) return "Missing · due soon";
  if (complete && item.expires_on && item.expires_on <= soon) return "Due soon";
  return complete ? "Complete" : "Missing";
}
